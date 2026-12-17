"""
Open-Meteo weather integration service for Spotter.

Fetches hourly weather forecasts for route checkpoints and evaluates each
checkpoint's arrival time and 48-hour forecast timeline against the Weather Risk Engine.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
import hashlib
import threading
import time
from typing import Any, Dict, List, Optional, Tuple
import requests
from django.conf import settings
from django.core.cache import cache
from django.db import OperationalError, ProgrammingError

from risk_engine import RiskLevel, assess_checkpoint_risk

from .models import WeatherForecastCache

OPEN_METEO_CACHE_TTL_SECONDS = 1800  # 30 minutes
OPEN_METEO_COOLDOWN_KEY = "open_meteo:rate_limit_until_v2"
OPEN_METEO_DEFAULT_COOLDOWN_SECONDS = 60
OPEN_METEO_CHUNK_SIZE = 40
OPEN_METEO_GRID_DEGREES = 0.25  # ~17 mi, matching global NWP model grid resolution
_OPEN_METEO_FETCH_LOCK = threading.Lock()


class WeatherServiceError(Exception):
    """Raised when Open-Meteo weather data cannot be retrieved or parsed."""

    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.status_code = status_code


OPEN_METEO_WMO_CODES: dict[int, str] = {
    0: "Clear sky",
    1: "Mainly clear",
    2: "Partly cloudy",
    3: "Overcast",
    45: "Fog",
    48: "Depositing rime fog",
    51: "Light drizzle",
    53: "Moderate drizzle",
    55: "Dense drizzle",
    56: "Light freezing drizzle",
    57: "Dense freezing drizzle",
    61: "Slight rain",
    63: "Moderate rain",
    65: "Heavy rain",
    66: "Light freezing rain",
    67: "Heavy freezing rain",
    71: "Slight snow",
    73: "Moderate snow",
    75: "Heavy snow",
    77: "Snow grains",
    80: "Slight rain showers",
    81: "Moderate rain showers",
    82: "Violent rain showers",
    85: "Slight snow showers",
    86: "Heavy snow showers",
    95: "Thunderstorm",
    96: "Thunderstorm with slight hail",
    99: "Thunderstorm with heavy hail",
}


def describe_weather_code(code: Optional[int]) -> str:
    if code is None:
        return "Unknown"
    return OPEN_METEO_WMO_CODES.get(int(code), f"Weather code {code}")


def parse_utc_datetime(iso_str: str) -> datetime:
    """Parse an ISO datetime string into a timezone-aware UTC datetime."""
    cleaned = iso_str.strip()
    if cleaned.endswith("Z"):
        cleaned = cleaned[:-1] + "+00:00"
    dt = datetime.fromisoformat(cleaned)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _parse_retry_after_seconds(header_val: Optional[str]) -> Optional[float]:
    """Parse HTTP Retry-After header (seconds or HTTP-date) into remaining seconds."""
    if not header_val:
        return None
    cleaned = header_val.strip()
    if cleaned.isdigit():
        return max(0.0, float(cleaned))
    try:
        target_dt = parsedate_to_datetime(cleaned)
        if target_dt.tzinfo is None:
            target_dt = target_dt.replace(tzinfo=timezone.utc)
        return max(0.0, (target_dt - datetime.now(timezone.utc)).total_seconds())
    except (TypeError, ValueError):
        return None


def _snap_to_grid(coord: float, step: float = OPEN_METEO_GRID_DEGREES) -> float:
    return round(round(float(coord) / step) * step, 2)


def _grid_cache_key(lat: float, lon: float) -> Tuple[str, float, float]:
    """
    Snap coordinates to a 0.25-degree weather grid (~17 mi) so nearby checkpoints
    across all 3 alternative routes share one cached forecast entry.
    """
    snapped_lat = _snap_to_grid(lat)
    snapped_lon = _snap_to_grid(lon)
    raw = f"open_meteo_v3:{snapped_lat:.2f},{snapped_lon:.2f}"
    return hashlib.md5(raw.encode("utf-8")).hexdigest(), snapped_lat, snapped_lon


def _cache_get_shared(cache_key: str) -> Any:
    """Read from L1 Django cache first, falling back to persistent L2 DB cache."""
    val = cache.get(cache_key)
    if val is not None:
        return val
    try:
        now = datetime.now(timezone.utc)
        row = WeatherForecastCache.objects.filter(
            cache_key=cache_key, expires_at__gt=now
        ).first()
        if row is not None:
            remaining = max(1, int((row.expires_at - now).total_seconds()))
            cache.set(cache_key, row.payload, timeout=remaining)
            return row.payload
    except (OperationalError, ProgrammingError):
        # Gracefully fall back to L1 cache if weather table migration hasn't run yet
        pass
    return None


def _cache_set_shared(cache_key: str, payload: Any, ttl_seconds: int) -> None:
    """Store in both L1 Django cache and persistent L2 DB cache."""
    cache.set(cache_key, payload, timeout=ttl_seconds)
    try:
        expires_at = datetime.now(timezone.utc) + timedelta(seconds=ttl_seconds)
        WeatherForecastCache.objects.update_or_create(
            cache_key=cache_key,
            defaults={"payload": payload, "expires_at": expires_at},
        )
    except (OperationalError, ProgrammingError):
        pass


def _extract_429_cooldown(response: Optional[requests.Response]) -> tuple[int, str]:
    """
    Inspect HTTP 429 headers and Open-Meteo JSON reason to determine a safe cooldown.
    """
    retry_after = (
        _parse_retry_after_seconds(response.headers.get("Retry-After"))
        if response is not None
        else None
    )
    reason = ""
    if response is not None:
        try:
            body = response.json()
            if isinstance(body, dict) and body.get("reason"):
                reason = str(body["reason"])
        except ValueError:
            pass

    lower_reason = reason.lower()
    if retry_after is not None and retry_after > 0:
        cooldown = int(min(max(retry_after, 5.0), 600.0))
    elif "daily" in lower_reason:
        cooldown = 600
    elif "hourly" in lower_reason:
        cooldown = 300
    elif "minutely" in lower_reason:
        cooldown = 60
    else:
        cooldown = OPEN_METEO_DEFAULT_COOLDOWN_SECONDS

    detail = reason or "Open-Meteo weather API rate limit exceeded (HTTP 429)."
    return cooldown, detail


def _fetch_open_meteo_batch(coords: List[tuple[float, float]]) -> List[Dict[str, Any]]:
    """
    Fetch Open-Meteo hourly forecasts for checkpoints efficiently:
      - Deduplicates coordinates on a 0.25-degree grid (~17 mi) across all routes
      - Reuses L1 (LocMem) + L2 (DB) cached forecasts (30-min TTL)
      - Serializes outbound Open-Meteo calls with a lock to avoid parallel bursts
      - Stops retrying immediately on 429 rate limits and sets a shared cooldown
    """
    if not coords:
        return []

    results: List[Optional[Dict[str, Any]]] = [None] * len(coords)
    missing_indices_by_key: Dict[str, List[int]] = {}
    missing_coords: List[tuple[str, float, float]] = []

    for idx, (lat, lon) in enumerate(coords):
        cache_key, snapped_lat, snapped_lon = _grid_cache_key(lat, lon)
        cached = _cache_get_shared(cache_key)
        if cached is not None:
            results[idx] = cached
        else:
            if cache_key not in missing_indices_by_key:
                missing_indices_by_key[cache_key] = []
                missing_coords.append((cache_key, snapped_lat, snapped_lon))
            missing_indices_by_key[cache_key].append(idx)

    if not missing_coords:
        return [r for r in results if r is not None]

    with _OPEN_METEO_FETCH_LOCK:
        # Re-check shared cache after acquiring lock
        still_missing: List[tuple[str, float, float]] = []
        for cache_key, snapped_lat, snapped_lon in missing_coords:
            cached = _cache_get_shared(cache_key)
            if cached is not None:
                for target_idx in missing_indices_by_key[cache_key]:
                    results[target_idx] = cached
            else:
                still_missing.append((cache_key, snapped_lat, snapped_lon))

        if not still_missing:
            return [r for r in results if r is not None]

        # Respect active 429 cooldown across workers
        cooldown_state = _cache_get_shared(OPEN_METEO_COOLDOWN_KEY)
        now_ts = time.time()
        if isinstance(cooldown_state, dict):
            until_ts = float(cooldown_state.get("until", 0.0))
            if until_ts > now_ts:
                remaining = max(1, int(round(until_ts - now_ts)))
                raise WeatherServiceError(
                    f"Open-Meteo weather API rate limit exceeded (HTTP 429). Please wait ~{remaining}s and try again.",
                    status_code=429,
                )

        for chunk_start in range(0, len(still_missing), OPEN_METEO_CHUNK_SIZE):
            chunk = still_missing[chunk_start : chunk_start + OPEN_METEO_CHUNK_SIZE]
            if chunk_start > 0:
                time.sleep(0.5)

            latitudes = ",".join(f"{lat:.2f}" for _, lat, _ in chunk)
            longitudes = ",".join(f"{lon:.2f}" for _, _, lon in chunk)

            params = {
                "latitude": latitudes,
                "longitude": longitudes,
                "hourly": ",".join(
                    [
                        "temperature_2m",
                        "precipitation",
                        "rain",
                        "snowfall",
                        "wind_speed_10m",
                        "wind_gusts_10m",
                        "wind_direction_10m",
                        "weather_code",
                    ]
                ),
                "wind_speed_unit": "mph",
                "precipitation_unit": "inch",
                "temperature_unit": "fahrenheit",
                "timezone": "UTC",
                "forecast_days": 4,
            }

            payload = None
            last_exc: Optional[Exception] = None
            last_response: Optional[requests.Response] = None
            last_status = 502

            # Max 2 attempts: never hammer Open-Meteo on HTTP 429
            for attempt in range(2):
                try:
                    response = requests.get(
                        settings.OPEN_METEO_BASE_URL,
                        params=params,
                        timeout=12,
                    )
                    last_response = response
                    if response.status_code == 429:
                        last_status = 429
                        retry_after = _parse_retry_after_seconds(
                            response.headers.get("Retry-After")
                        )
                        # Only do 1 brief retry if Retry-After explicitly says <= 3s
                        if attempt == 0 and retry_after is not None and 0 < retry_after <= 3.0:
                            time.sleep(retry_after)
                            continue
                        break

                    response.raise_for_status()
                    payload = response.json()
                    break
                except requests.RequestException as exc:
                    last_exc = exc
                    resp_obj = getattr(exc, "response", None) or last_response
                    if getattr(resp_obj, "status_code", None) == 429:
                        last_status = 429
                        last_response = resp_obj
                        break
                    if attempt == 0:
                        time.sleep(1.0)
                        continue
                except ValueError as exc:
                    raise WeatherServiceError(f"Invalid JSON from Open-Meteo API: {exc}") from exc

            if payload is None:
                if last_status == 429:
                    cooldown, _reason = _extract_429_cooldown(last_response)
                    _cache_set_shared(
                        OPEN_METEO_COOLDOWN_KEY,
                        {"until": time.time() + cooldown},
                        ttl_seconds=cooldown,
                    )
                    raise WeatherServiceError(
                        f"Open-Meteo weather API rate limit exceeded (HTTP 429). Please wait ~{cooldown}s and try again.",
                        status_code=429,
                    )
                raise WeatherServiceError(f"Open-Meteo API request failed: {last_exc}")

            if isinstance(payload, list):
                fetched_list = payload
            elif isinstance(payload, dict):
                if payload.get("error"):
                    raise WeatherServiceError(
                        f"Open-Meteo error: {payload.get('reason', 'Unknown error')}"
                    )
                fetched_list = [payload]
            else:
                raise WeatherServiceError("Unexpected response structure from Open-Meteo API")

            if len(fetched_list) != len(chunk):
                raise WeatherServiceError("Open-Meteo batch response count mismatch")

            for (cache_key, _, _), item in zip(chunk, fetched_list):
                _cache_set_shared(cache_key, item, ttl_seconds=OPEN_METEO_CACHE_TTL_SECONDS)
                for target_idx in missing_indices_by_key[cache_key]:
                    results[target_idx] = item

    return [r for r in results if r is not None]


def _select_hour_index(hourly_times: List[str], target_dt: datetime) -> int:
    """Return index in `hourly_times` closest to `target_dt`."""
    if not hourly_times:
        return 0

    best_idx = 0
    best_diff = float("inf")
    for idx, t_str in enumerate(hourly_times):
        dt = parse_utc_datetime(t_str)
        diff = abs((dt - target_dt).total_seconds())
        if diff < best_diff:
            best_diff = diff
            best_idx = idx
    return best_idx


def _extract_hour_metrics(
    forecast: Dict[str, Any],
    idx: int,
    load_weight_lbs: float,
) -> Dict[str, Any]:
    """Extract normalized weather metrics & risk assessment at hourly index `idx`."""
    hourly = forecast.get("hourly", {})
    units = forecast.get("hourly_units", {})

    def val(key: str, default: float = 0.0) -> float:
        arr = hourly.get(key) or []
        if idx < len(arr) and arr[idx] is not None:
            return float(arr[idx])
        return default

    wind_mph = round(val("wind_speed_10m", 0.0), 1)
    wind_gusts_mph = round(val("wind_gusts_10m", wind_mph), 1)
    wind_dir = round(val("wind_direction_10m", 0.0), 0)

    rain_raw = val("rain", 0.0)
    precip_raw = val("precipitation", 0.0)
    snow_raw = val("snowfall", 0.0)

    snow_unit = str(units.get("snowfall", "inch")).lower()
    if "cm" in snow_unit:
        snow_in_hr = snow_raw / 2.54
    else:
        snow_in_hr = snow_raw

    rain_in_hr = rain_raw if rain_raw > 0 else (precip_raw if snow_in_hr == 0 else 0.0)

    rain_in_hr = round(rain_in_hr, 3)
    snow_in_hr = round(snow_in_hr, 3)
    temp_f = round(val("temperature_2m", 50.0), 1)

    codes = hourly.get("weather_code") or []
    weather_code = int(codes[idx]) if idx < len(codes) and codes[idx] is not None else 0

    risk = assess_checkpoint_risk(
        wind_mph=wind_mph,
        rain_in_hr=rain_in_hr,
        snow_in_hr=snow_in_hr,
        load_weight_lbs=load_weight_lbs,
    )

    times = hourly.get("time") or []
    forecast_time = times[idx] if idx < len(times) else ""

    return {
        "weather_available": True,
        "forecast_time": forecast_time,
        "temperature_f": temp_f,
        "wind_mph": wind_mph,
        "wind_gusts_mph": wind_gusts_mph,
        "wind_direction_deg": wind_dir,
        "rain_in_hr": rain_in_hr,
        "snow_in_hr": snow_in_hr,
        "weather_code": weather_code,
        "condition": describe_weather_code(weather_code),
        "risk_level": risk.risk_level,
        "risk_score": risk.risk_score,
        "wind_risk": risk.wind_risk,
        "rain_risk": risk.rain_risk,
        "snow_risk": risk.snow_risk,
        "load_adjusted": risk.load_adjusted,
        "risk_reasons": risk.reasons,
    }


def _unavailable_checkpoint_weather(error_message: str) -> Dict[str, Any]:
    """Return explicit unavailable weather metadata without fabricating readings."""
    return {
        "weather_available": False,
        "weather_error": error_message,
        "forecast_time": "",
        "temperature_f": None,
        "wind_mph": None,
        "wind_gusts_mph": None,
        "wind_direction_deg": None,
        "rain_in_hr": None,
        "snow_in_hr": None,
        "weather_code": None,
        "condition": "Weather data unavailable",
        "risk_level": RiskLevel.UNAVAILABLE.value,
        "risk_score": None,
        "wind_risk": RiskLevel.UNAVAILABLE.value,
        "rain_risk": RiskLevel.UNAVAILABLE.value,
        "snow_risk": RiskLevel.UNAVAILABLE.value,
        "load_adjusted": False,
        "risk_reasons": [error_message],
        "hourly_forecast": [],
    }


def _build_checkpoint_payload(
    cp: Dict[str, Any],
    fc: Dict[str, Any],
    load_weight_lbs: float,
    slider_origin: datetime,
    horizon: int,
) -> Dict[str, Any]:
    hourly = fc.get("hourly", {})
    times: List[str] = hourly.get("time", [])

    arrival_iso = cp.get("estimated_arrival")
    target_dt = parse_utc_datetime(arrival_iso) if arrival_iso else slider_origin
    arrival_idx = _select_hour_index(times, target_dt)
    arrival_weather = _extract_hour_metrics(fc, arrival_idx, load_weight_lbs)

    eta_offset_seconds = float(cp.get("eta_minutes", 0.0)) * 60.0
    slider_start_idx = _select_hour_index(
        times, slider_origin + timedelta(seconds=eta_offset_seconds)
    )

    hourly_timeline: List[Dict[str, Any]] = []
    for offset in range(horizon + 1):
        hour_idx = min(slider_start_idx + offset, max(0, len(times) - 1))
        metrics = _extract_hour_metrics(fc, hour_idx, load_weight_lbs)
        hourly_timeline.append(
            {
                "offset_hour": offset,
                "forecast_time": metrics["forecast_time"],
                "wind_mph": metrics["wind_mph"],
                "rain_in_hr": metrics["rain_in_hr"],
                "snow_in_hr": metrics["snow_in_hr"],
                "temperature_f": metrics["temperature_f"],
                "condition": metrics["condition"],
                "risk_level": metrics["risk_level"],
                "risk_score": metrics["risk_score"],
            }
        )

    return {
        **cp,
        **arrival_weather,
        "hourly_forecast": hourly_timeline,
    }


def enrich_checkpoints_with_weather(
    checkpoints: List[Dict[str, Any]],
    load_weight_lbs: float,
    base_departure_utc: Optional[datetime] = None,
    forecast_horizon_hours: int = 48,
    allow_unavailable: bool = False,
) -> List[Dict[str, Any]]:
    """
    Fetch Open-Meteo forecasts for a list of route checkpoints and attach:
      - Arrival-time weather & risk assessment
      - 0..48h hourly forecast timeline for interactive heatmap slider updates

    When `allow_unavailable=True`, cached checkpoints still receive real weather
    and uncached checkpoints affected by a temporary Open-Meteo failure are marked
    explicitly as `weather_available=False` / `risk_level="Unavailable"` rather
    than crashing route planning or fabricating safe readings.
    """
    if not checkpoints:
        return []

    coords = [(float(cp["lat"]), float(cp["lon"])) for cp in checkpoints]
    horizon = max(1, min(int(forecast_horizon_hours), 72))
    now_utc = datetime.now(timezone.utc)
    slider_origin = base_departure_utc or now_utc

    try:
        forecasts = _fetch_open_meteo_batch(coords)
    except WeatherServiceError as exc:
        if not allow_unavailable:
            raise
        # Best-effort: serve any checkpoints already in cache, mark others Unavailable
        err_msg = str(exc)
        enriched_fallback: List[Dict[str, Any]] = []
        for cp, (lat, lon) in zip(checkpoints, coords):
            cache_key, _, _ = _grid_cache_key(lat, lon)
            cached = _cache_get_shared(cache_key)
            if cached is not None:
                enriched_fallback.append(
                    _build_checkpoint_payload(
                        cp, cached, load_weight_lbs, slider_origin, horizon
                    )
                )
            else:
                enriched_fallback.append(
                    {
                        **cp,
                        **_unavailable_checkpoint_weather(err_msg),
                    }
                )
        return enriched_fallback

    if len(forecasts) != len(checkpoints):
        raise WeatherServiceError(
            f"Mismatch between checkpoints ({len(checkpoints)}) and Open-Meteo responses ({len(forecasts)})"
        )

    return [
        _build_checkpoint_payload(cp, fc, load_weight_lbs, slider_origin, horizon)
        for cp, fc in zip(checkpoints, forecasts)
    ]
