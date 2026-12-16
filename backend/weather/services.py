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
from typing import Any, Dict, List, Optional
import requests
from django.conf import settings
from django.core.cache import cache

from risk_engine import assess_checkpoint_risk

OPEN_METEO_CACHE_TTL_SECONDS = 1800  # 30 minutes
OPEN_METEO_COOLDOWN_KEY = "open_meteo:rate_limit_until"
OPEN_METEO_DEFAULT_COOLDOWN_SECONDS = 30
OPEN_METEO_CHUNK_SIZE = 50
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


def _grid_cache_key(lat: float, lon: float) -> str:
    """
    Snap coordinates to a 0.1-degree grid (~7 mi / ~11 km), matching Open-Meteo's
    forecast model resolution, to maximize deduplication and cache hits across routes.
    """
    raw = f"open_meteo_v2:{lat:.1f},{lon:.1f}"
    return hashlib.md5(raw.encode("utf-8")).hexdigest()


def _fetch_open_meteo_batch(coords: List[tuple[float, float]]) -> List[Dict[str, Any]]:
    """
    Fetch Open-Meteo hourly forecasts for checkpoints efficiently:
      - Deduplicates coordinates on a ~0.1-degree weather grid across all routes
      - Reuses cached Django cache responses (30-min TTL)
      - Serializes outbound Open-Meteo fetches with a lock to prevent parallel bursts
      - Batches up to 50 unique coordinates per request with sequential pacing
      - Applies exponential backoff + Retry-After handling and a 429 cooldown guard
    """
    if not coords:
        return []

    results: List[Optional[Dict[str, Any]]] = [None] * len(coords)
    missing_indices_by_key: Dict[str, List[int]] = {}
    missing_coords: List[tuple[str, float, float]] = []

    for idx, (lat, lon) in enumerate(coords):
        cache_key = _grid_cache_key(lat, lon)
        cached = cache.get(cache_key)
        if cached is not None:
            results[idx] = cached
        else:
            if cache_key not in missing_indices_by_key:
                missing_indices_by_key[cache_key] = []
                # Use the 1-decimal snapped center for cleaner upstream batching
                missing_coords.append((cache_key, round(lat, 1), round(lon, 1)))
            missing_indices_by_key[cache_key].append(idx)

    if not missing_coords:
        return [r for r in results if r is not None]

    with _OPEN_METEO_FETCH_LOCK:
        # Re-check cache after acquiring lock in case another request just populated it
        still_missing: List[tuple[str, float, float]] = []
        for cache_key, snapped_lat, snapped_lon in missing_coords:
            cached = cache.get(cache_key)
            if cached is not None:
                for target_idx in missing_indices_by_key[cache_key]:
                    results[target_idx] = cached
            else:
                still_missing.append((cache_key, snapped_lat, snapped_lon))

        if not still_missing:
            return [r for r in results if r is not None]

        # Respect active 429 cooldown to avoid extending an upstream IP throttle
        rate_limit_until = cache.get(OPEN_METEO_COOLDOWN_KEY)
        now_ts = time.time()
        if isinstance(rate_limit_until, (int, float)) and rate_limit_until > now_ts:
            remaining = max(1, int(round(rate_limit_until - now_ts)))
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
                "forecast_days": 7,
            }

            payload = None
            last_exc: Optional[Exception] = None
            last_status = 502
            retry_after_seconds: Optional[float] = None

            for attempt in range(3):
                try:
                    response = requests.get(
                        settings.OPEN_METEO_BASE_URL,
                        params=params,
                        timeout=15,
                    )
                    if response.status_code == 429:
                        last_status = 429
                        retry_after_seconds = _parse_retry_after_seconds(
                            response.headers.get("Retry-After")
                        )
                        # If Open-Meteo asks us to wait > 5s, fail fast & activate cooldown
                        if retry_after_seconds is not None and retry_after_seconds > 5.0:
                            break
                        if attempt < 2:
                            backoff_s = (
                                retry_after_seconds
                                if retry_after_seconds is not None
                                else min(4.0, 1.0 * (2**attempt))
                            )
                            time.sleep(backoff_s)
                            continue
                    response.raise_for_status()
                    payload = response.json()
                    break
                except requests.RequestException as exc:
                    last_exc = exc
                    resp_obj = getattr(exc, "response", None)
                    if getattr(resp_obj, "status_code", None) == 429:
                        last_status = 429
                        retry_after_seconds = _parse_retry_after_seconds(
                            resp_obj.headers.get("Retry-After") if resp_obj else None
                        )
                        if retry_after_seconds is not None and retry_after_seconds > 5.0:
                            break
                    if attempt < 2:
                        backoff_s = (
                            min(4.0, retry_after_seconds)
                            if last_status == 429 and retry_after_seconds is not None
                            else 1.0 * (2**attempt)
                        )
                        time.sleep(backoff_s)
                        continue
                except ValueError as exc:
                    raise WeatherServiceError(f"Invalid JSON from Open-Meteo API: {exc}") from exc

            if payload is None:
                if last_status == 429:
                    cooldown = int(
                        max(
                            OPEN_METEO_DEFAULT_COOLDOWN_SECONDS,
                            min(retry_after_seconds or OPEN_METEO_DEFAULT_COOLDOWN_SECONDS, 120.0),
                        )
                    )
                    cache.set(OPEN_METEO_COOLDOWN_KEY, time.time() + cooldown, timeout=cooldown)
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
                cache.set(cache_key, item, timeout=OPEN_METEO_CACHE_TTL_SECONDS)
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

    # Open-Meteo `rain` is liquid rain; fallback to `precipitation` if `rain` is missing/0 when no snow.
    rain_raw = val("rain", 0.0)
    precip_raw = val("precipitation", 0.0)
    snow_raw = val("snowfall", 0.0)

    # Convert snowfall if Open-Meteo returns cm even when precipitation_unit=inch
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


def enrich_checkpoints_with_weather(
    checkpoints: List[Dict[str, Any]],
    load_weight_lbs: float,
    base_departure_utc: Optional[datetime] = None,
    forecast_horizon_hours: int = 48,
) -> List[Dict[str, Any]]:
    """
    Fetch Open-Meteo forecasts for a list of route checkpoints and attach:
      - Arrival-time weather & risk assessment
      - 0..48h hourly forecast timeline for interactive heatmap slider updates
    """
    if not checkpoints:
        return []

    coords = [(float(cp["lat"]), float(cp["lon"])) for cp in checkpoints]
    forecasts = _fetch_open_meteo_batch(coords)

    if len(forecasts) != len(checkpoints):
        raise WeatherServiceError(
            f"Mismatch between checkpoints ({len(checkpoints)}) and Open-Meteo responses ({len(forecasts)})"
        )

    horizon = max(1, min(int(forecast_horizon_hours), 72))
    now_utc = datetime.now(timezone.utc)
    slider_origin = base_departure_utc or now_utc

    enriched: List[Dict[str, Any]] = []
    for cp, fc in zip(checkpoints, forecasts):
        hourly = fc.get("hourly", {})
        times: List[str] = hourly.get("time", [])

        arrival_iso = cp.get("estimated_arrival")
        target_dt = parse_utc_datetime(arrival_iso) if arrival_iso else slider_origin
        arrival_idx = _select_hour_index(times, target_dt)
        arrival_weather = _extract_hour_metrics(fc, arrival_idx, load_weight_lbs)

        # Build 0..48h forecast timeline relative to slider_origin + checkpoint ETA offset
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

        enriched.append(
            {
                **cp,
                **arrival_weather,
                "hourly_forecast": hourly_timeline,
            }
        )

    return enriched
