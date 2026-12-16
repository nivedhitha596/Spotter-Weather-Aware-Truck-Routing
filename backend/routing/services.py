"""
Mapbox Geocoding, Mapbox Directions, and Checkpoint Geometry services.
"""

from __future__ import annotations

from datetime import datetime, timedelta
import hashlib
import math
from typing import Any, Dict, List, Tuple
from urllib.parse import quote
import requests
from django.conf import settings
from django.core.cache import cache


class RoutingServiceError(Exception):
    """Raised when Mapbox routing or geocoding fails or is misconfigured."""

    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.status_code = status_code


METERS_TO_MILES = 0.000621371192
EARTH_RADIUS_MILES = 3958.7613

ROUTE_COLORS = [
    "#0D9488",  # Route 1 / Teal
    "#2563EB",  # Route 2 / Cobalt Blue
    "#D97706",  # Route 3 / Amber
]


def _require_mapbox_token() -> str:
    token = settings.MAPBOX_ACCESS_TOKEN
    if not token or token == "your_mapbox_access_token_here":
        raise RoutingServiceError(
            "MAPBOX_ACCESS_TOKEN is not configured on the backend. Add a valid Mapbox token to backend/.env.",
            status_code=503,
        )
    return token


def haversine_miles(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calculate great-circle distance between two (lat, lon) points in miles."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)

    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return EARTH_RADIUS_MILES * c


def geocode_location(query: str, limit: int = 5) -> List[Dict[str, Any]]:
    """Search places via Mapbox Geocoding API (cached for 1 hour)."""
    normalized = query.strip().lower()
    cache_key = hashlib.md5(f"geocode:{normalized}:{limit}".encode("utf-8")).hexdigest()
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    token = _require_mapbox_token()
    encoded = quote(query.strip(), safe="")
    url = f"https://api.mapbox.com/geocoding/v5/mapbox.places/{encoded}.json"

    try:
        response = requests.get(
            url,
            params={
                "access_token": token,
                "limit": max(1, min(limit, 10)),
                "types": "place,locality,region,address,postcode,poi",
            },
            timeout=10,
        )
        if response.status_code in (401, 403):
            raise RoutingServiceError(
                "Invalid or unauthorized Mapbox access token. Check MAPBOX_ACCESS_TOKEN in backend/.env.",
                status_code=502,
            )
        response.raise_for_status()
        payload = response.json()
    except RoutingServiceError:
        raise
    except requests.RequestException as exc:
        raise RoutingServiceError(f"Mapbox Geocoding request failed: {exc}", status_code=502) from exc

    features = payload.get("features") or []
    results = []
    for feat in features:
        center = feat.get("center") or []
        if len(center) != 2:
            continue
        results.append(
            {
                "id": feat.get("id", ""),
                "name": feat.get("text", ""),
                "place_name": feat.get("place_name", ""),
                "lon": float(center[0]),
                "lat": float(center[1]),
            }
        )
    cache.set(cache_key, results, timeout=3600)
    return results


def resolve_place_coordinates(
    place_text: str,
    provided_coords: Dict[str, float] | None = None,
) -> Tuple[str, float, float]:
    """Return (resolved_label, lat, lon) from provided coords or Mapbox Geocoding."""
    if provided_coords and "lat" in provided_coords and "lon" in provided_coords:
        return (
            place_text,
            float(provided_coords["lat"]),
            float(provided_coords["lon"]),
        )

    matches = geocode_location(place_text, limit=1)
    if not matches:
        raise RoutingServiceError(
            f"Could not find location '{place_text}' via Mapbox Geocoding.",
            status_code=404,
        )
    top = matches[0]
    return (top["place_name"] or place_text, top["lat"], top["lon"])


def _extract_route_summary(mapbox_route: Dict[str, Any], index: int) -> str:
    legs = mapbox_route.get("legs") or []
    leg_summaries = [
        str(leg.get("summary", "")).strip()
        for leg in legs
        if str(leg.get("summary", "")).strip()
    ]
    if leg_summaries:
        return f"Via {' / '.join(leg_summaries)}"
    return f"Corridor Option {index + 1}"


def _fetch_directions(
    origin: Tuple[float, float],
    destination: Tuple[float, float],
    token: str,
    alternatives: bool = True,
    exclude: str | None = None,
) -> List[Dict[str, Any]]:
    o_lat, o_lon = origin
    d_lat, d_lon = destination
    url = f"https://api.mapbox.com/directions/v5/mapbox/driving/{o_lon},{o_lat};{d_lon},{d_lat}"
    params: Dict[str, Any] = {
        "alternatives": "true" if alternatives else "false",
        "geometries": "geojson",
        "overview": "full",
        "steps": "false",
        "access_token": token,
    }
    if exclude:
        params["exclude"] = exclude

    try:
        response = requests.get(url, params=params, timeout=15)
        if response.status_code in (401, 403):
            raise RoutingServiceError(
                "Invalid or unauthorized Mapbox access token. Check MAPBOX_ACCESS_TOKEN in backend/.env.",
                status_code=502,
            )
        if response.status_code == 422:
            err_payload = response.json()
            raise RoutingServiceError(
                f"Mapbox Directions rejected coordinates: {err_payload.get('message', 'Unprocessable route')}",
                status_code=400,
            )
        response.raise_for_status()
        payload = response.json()
    except RoutingServiceError:
        raise
    except requests.RequestException as exc:
        raise RoutingServiceError(f"Mapbox Directions request failed: {exc}", status_code=502) from exc

    if payload.get("code") != "Ok":
        msg = payload.get("message") or payload.get("code") or "No route found"
        raise RoutingServiceError(f"Mapbox Directions error: {msg}", status_code=400)

    return payload.get("routes") or []


def fetch_alternative_routes(
    origin: Tuple[float, float],
    destination: Tuple[float, float],
) -> List[Dict[str, Any]]:
    """
    Fetch up to 3 real alternative driving routes from Mapbox Directions API.
    If the primary call returns fewer than 3 distinct routes, query Mapbox with
    route exclusions (toll / motorway) to gather additional real road alternatives.
    """
    token = _require_mapbox_token()
    raw_routes = _fetch_directions(origin, destination, token, alternatives=True)

    seen_signatures: set[tuple[int, int, str]] = set()
    unique_routes: List[Dict[str, Any]] = []

    def add_routes(candidates: List[Dict[str, Any]]) -> None:
        for r in candidates:
            dist_bucket = round(float(r.get("distance", 0.0)) / 500.0)
            dur_bucket = round(float(r.get("duration", 0.0)) / 120.0)
            summary = _extract_route_summary(r, len(unique_routes))
            sig = (dist_bucket, dur_bucket, summary)
            if sig not in seen_signatures:
                seen_signatures.add(sig)
                unique_routes.append(r)
            if len(unique_routes) >= 3:
                break

    add_routes(raw_routes)

    if len(unique_routes) < 3:
        for exclude_opt in ("toll", "motorway"):
            if len(unique_routes) >= 3:
                break
            try:
                extra = _fetch_directions(
                    origin, destination, token, alternatives=False, exclude=exclude_opt
                )
                add_routes(extra)
            except RoutingServiceError:
                continue

    if not unique_routes:
        raise RoutingServiceError("Mapbox Directions returned no drivable routes.", status_code=404)

    normalized: List[Dict[str, Any]] = []
    for idx, r in enumerate(unique_routes[:3]):
        distance_miles = round(float(r.get("distance", 0.0)) * METERS_TO_MILES, 2)
        duration_seconds = float(r.get("duration", 0.0))
        duration_minutes = round(duration_seconds / 60.0, 1)
        geometry = r.get("geometry") or {"type": "LineString", "coordinates": []}

        normalized.append(
            {
                "id": f"route-{idx + 1}",
                "name": f"Route {idx + 1}",
                "summary": _extract_route_summary(r, idx),
                "color": ROUTE_COLORS[idx % len(ROUTE_COLORS)],
                "distance_miles": distance_miles,
                "duration_seconds": duration_seconds,
                "duration_minutes": duration_minutes,
                "geometry": geometry,
            }
        )

    return normalized


def generate_route_checkpoints(
    geometry: Dict[str, Any],
    total_distance_miles: float,
    duration_seconds: float,
    departure_dt_utc: datetime,
    interval_miles: int,
) -> List[Dict[str, Any]]:
    """
    Sample checkpoints every `interval_miles` (10, 25, or 50 mi) along a GeoJSON
    LineString, computing cumulative distance and estimated arrival time at each point.
    """
    coords = geometry.get("coordinates") or []
    if not coords:
        return []

    # Build cumulative Haversine distances along polyline vertices
    cum_miles: List[float] = [0.0]
    for i in range(1, len(coords)):
        lon1, lat1 = float(coords[i - 1][0]), float(coords[i - 1][1])
        lon2, lat2 = float(coords[i][0]), float(coords[i][1])
        cum_miles.append(cum_miles[-1] + haversine_miles(lat1, lon1, lat2, lon2))

    poly_total = cum_miles[-1]
    effective_total = total_distance_miles if total_distance_miles > 0 else poly_total
    scale = (effective_total / poly_total) if poly_total > 0 else 1.0

    scaled_cum = [d * scale for d in cum_miles]
    step = float(interval_miles)

    targets: List[float] = [0.0]
    next_mark = step
    while next_mark < effective_total - 1.0:
        targets.append(next_mark)
        next_mark += step
    if effective_total > 0.5:
        targets.append(effective_total)

    checkpoints: List[Dict[str, Any]] = []
    seg_idx = 0
    for cp_idx, target_mile in enumerate(targets):
        while seg_idx < len(scaled_cum) - 2 and scaled_cum[seg_idx + 1] < target_mile:
            seg_idx += 1

        d0 = scaled_cum[seg_idx]
        d1 = scaled_cum[seg_idx + 1] if seg_idx + 1 < len(scaled_cum) else d0
        lon0, lat0 = float(coords[seg_idx][0]), float(coords[seg_idx][1])
        if seg_idx + 1 < len(coords) and d1 > d0:
            lon1, lat1 = float(coords[seg_idx + 1][0]), float(coords[seg_idx + 1][1])
            t = max(0.0, min(1.0, (target_mile - d0) / (d1 - d0)))
            lat = lat0 + t * (lat1 - lat0)
            lon = lon0 + t * (lon1 - lon0)
        else:
            lat, lon = lat0, lon0

        progress = (target_mile / effective_total) if effective_total > 0 else 0.0
        elapsed_sec = progress * duration_seconds
        arrival_dt = departure_dt_utc + timedelta(seconds=elapsed_sec)

        checkpoints.append(
            {
                "index": cp_idx,
                "lat": round(lat, 5),
                "lon": round(lon, 5),
                "distance_from_start_miles": round(target_mile, 1),
                "progress_pct": round(progress * 100.0, 1),
                "eta_minutes": round(elapsed_sec / 60.0, 1),
                "estimated_arrival": arrival_dt.isoformat(),
            }
        )

    return checkpoints
