"""Views for Spotter routing, geocoding, recommendation, and history APIs."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import hashlib
from django.core.cache import cache
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from risk_engine import assess_checkpoint_risk, summarize_route_risk
from weather.services import enrich_checkpoints_with_weather

from .models import PlannedRouteHistory
from .recommendation import format_duration, recommend_routes
from .serializers import RoutePlanRequestSerializer, RouteRecommendRequestSerializer
from .services import (
    RoutingServiceError,
    fetch_alternative_routes,
    generate_route_checkpoints,
    geocode_location,
    resolve_place_coordinates,
)


class GeocodeSearchView(APIView):
    """GET /api/routes/geocode/?q=Chicago"""

    def get(self, request):
        query = str(request.query_params.get("q", "")).strip()
        if len(query) < 2:
            return Response({"results": []})

        try:
            results = geocode_location(query, limit=5)
        except RoutingServiceError as exc:
            return Response({"error": str(exc)}, status=exc.status_code)

        return Response({"results": results})


class PlanRouteView(APIView):
    """POST /api/routes/plan/"""

    def post(self, request):
        serializer = RoutePlanRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {"error": "Invalid route planning parameters", "details": serializer.errors},
                status=status.HTTP_400_BAD_REQUEST,
            )

        data = serializer.validated_data
        load_weight_lbs = float(data["load_weight_lbs"])
        interval_miles = int(data["checkpoint_interval_miles"])

        # Combine departure date + time and convert to UTC using browser offset
        # JS getTimezoneOffset() is (UTC - local) in minutes.
        local_dt = datetime.combine(data["departure_date"], data["departure_time"])
        tz_offset_mins = int(data.get("timezone_offset_minutes", 0))
        departure_utc = (local_dt + timedelta(minutes=tz_offset_mins)).replace(
            tzinfo=timezone.utc
        )

        try:
            origin_label, o_lat, o_lon = resolve_place_coordinates(
                data["origin"], data.get("origin_coords")
            )
            dest_label, d_lat, d_lon = resolve_place_coordinates(
                data["destination"], data.get("destination_coords")
            )

            plan_cache_raw = (
                f"route_plan:{o_lat:.4f},{o_lon:.4f}->{d_lat:.4f},{d_lon:.4f}"
                f"|{departure_utc.isoformat()}|{load_weight_lbs:.1f}|{interval_miles}"
            )
            plan_cache_key = hashlib.md5(plan_cache_raw.encode("utf-8")).hexdigest()
            cached_plan = cache.get(plan_cache_key)
            if cached_plan is not None:
                return Response(cached_plan)

            directions_key = hashlib.md5(
                f"mapbox_dirs:{o_lat:.4f},{o_lon:.4f}->{d_lat:.4f},{d_lon:.4f}".encode("utf-8")
            ).hexdigest()
            base_routes = cache.get(directions_key)
            if base_routes is None:
                base_routes = fetch_alternative_routes((o_lat, o_lon), (d_lat, d_lon))
                cache.set(directions_key, base_routes, timeout=1800)
        except RoutingServiceError as exc:
            return Response({"error": str(exc)}, status=exc.status_code)

        route_raw_checkpoints = [
            generate_route_checkpoints(
                geometry=route["geometry"],
                total_distance_miles=route["distance_miles"],
                duration_seconds=route["duration_seconds"],
                departure_dt_utc=departure_utc,
                interval_miles=interval_miles,
            )
            for route in base_routes
        ]

        # Batch-fetch Open-Meteo across all routes in one consolidated deduplicated pass.
        # On temporary weather outage (e.g., HTTP 429), keep Mapbox route alternatives
        # available while flagging affected checkpoints explicitly as Unavailable.
        combined_checkpoints = [cp for cps in route_raw_checkpoints for cp in cps]
        enriched_combined = enrich_checkpoints_with_weather(
            checkpoints=combined_checkpoints,
            load_weight_lbs=load_weight_lbs,
            base_departure_utc=departure_utc,
            forecast_horizon_hours=48,
            allow_unavailable=True,
        )

        weather_errors = [
            cp["weather_error"]
            for cp in enriched_combined
            if not cp.get("weather_available", True) and cp.get("weather_error")
        ]
        available_count = sum(1 for cp in enriched_combined if cp.get("weather_available", True))
        if not enriched_combined or available_count == len(enriched_combined):
            weather_status = "ok"
            weather_warning = None
        elif available_count == 0:
            weather_status = "unavailable"
            weather_warning = weather_errors[0] if weather_errors else (
                "Weather forecast data is temporarily unavailable. Routes are displayed without weather risk scoring."
            )
        else:
            weather_status = "partial"
            weather_warning = (
                f"Partial weather data: {available_count}/{len(enriched_combined)} checkpoints loaded from cache; "
                f"remaining checkpoints unavailable ({weather_errors[0]})."
                if weather_errors
                else "Partial weather data available."
            )

        evaluated_routes = []
        cursor = 0
        for route, raw_cps in zip(base_routes, route_raw_checkpoints):
            count = len(raw_cps)
            enriched_checkpoints = enriched_combined[cursor : cursor + count]
            cursor += count

            risk_summary = summarize_route_risk(
                checkpoints=enriched_checkpoints,
                total_distance_miles=route["distance_miles"],
                interval_miles=interval_miles,
            )
            arrival_utc = departure_utc + timedelta(seconds=route["duration_seconds"])

            evaluated_routes.append(
                {
                    **route,
                    "eta_display": format_duration(route["duration_minutes"]),
                    "estimated_arrival": arrival_utc.isoformat(),
                    "checkpoint_count": len(enriched_checkpoints),
                    "checkpoints": enriched_checkpoints,
                    "risk_summary": risk_summary,
                }
            )

        rec_result = recommend_routes(evaluated_routes)
        ranked_routes = rec_result["ranked_routes"]
        recommendation = rec_result["recommendation"]

        plan_id = None
        if recommendation.get("weather_available", True):
            history_entry = PlannedRouteHistory.objects.create(
                origin=origin_label,
                destination=dest_label,
                origin_lat=o_lat,
                origin_lon=o_lon,
                destination_lat=d_lat,
                destination_lon=d_lon,
                departure_datetime=departure_utc.isoformat(),
                load_weight_lbs=load_weight_lbs,
                checkpoint_interval_miles=interval_miles,
                recommended_route_name=recommendation["recommended_route_name"],
                recommended_eta_minutes=recommendation["eta_minutes"],
                recommended_distance_miles=recommendation["distance_miles"],
                recommended_average_risk=recommendation["average_risk"],
                recommended_max_risk=recommendation["max_risk_level"],
                recommendation_reason=recommendation["reason"],
                routes_summary=recommendation["risk_comparison"],
            )
            plan_id = history_entry.id

        response_payload = {
            "plan_id": plan_id,
            "origin": {
                "label": origin_label,
                "lat": o_lat,
                "lon": o_lon,
            },
            "destination": {
                "label": dest_label,
                "lat": d_lat,
                "lon": d_lon,
            },
            "departure_datetime": departure_utc.isoformat(),
            "load_weight_lbs": load_weight_lbs,
            "checkpoint_interval_miles": interval_miles,
            "weather_status": weather_status,
            "weather_warning": weather_warning,
            "routes": ranked_routes,
            "recommendation": recommendation,
        }
        if weather_status == "ok":
            cache.set(plan_cache_key, response_payload, timeout=600)
        return Response(response_payload)


class RecommendRoutesView(APIView):
    """
    POST /api/routes/recommend/

    Ranks candidate routes using the Spotter backend recommendation engine.
    If checkpoints contain raw weather fields without a `risk_summary`, evaluates
    each checkpoint using `risk_engine` and `load_weight_lbs`.
    """

    def post(self, request):
        serializer = RouteRecommendRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {"error": "Invalid recommendation payload", "details": serializer.errors},
                status=status.HTTP_400_BAD_REQUEST,
            )

        load_weight_lbs = float(serializer.validated_data.get("load_weight_lbs", 0.0))
        raw_routes = serializer.validated_data["routes"]

        normalized_routes = []
        for idx, route in enumerate(raw_routes):
            checkpoints = route.get("checkpoints") or []
            evaluated_cps = []
            for cp_idx, cp in enumerate(checkpoints):
                if "risk_level" in cp and "risk_score" in cp and not route.get("recalculate"):
                    evaluated_cps.append(cp)
                else:
                    risk = assess_checkpoint_risk(
                        wind_mph=float(cp.get("wind_mph", 0.0)),
                        rain_in_hr=float(cp.get("rain_in_hr", 0.0)),
                        snow_in_hr=float(cp.get("snow_in_hr", 0.0)),
                        load_weight_lbs=load_weight_lbs,
                    )
                    evaluated_cps.append(
                        {
                            "distance_from_start_miles": cp.get(
                                "distance_from_start_miles", cp_idx * 25.0
                            ),
                            **cp,
                            **risk.to_dict(),
                        }
                    )

            distance_miles = float(route.get("distance_miles", 0.0))
            interval_miles = float(route.get("checkpoint_interval_miles", 25.0))
            risk_summary = route.get("risk_summary") or summarize_route_risk(
                checkpoints=evaluated_cps,
                total_distance_miles=distance_miles,
                interval_miles=interval_miles,
            )

            normalized_routes.append(
                {
                    "id": route.get("id", f"route-{idx + 1}"),
                    "name": route.get("name", f"Route {idx + 1}"),
                    "distance_miles": distance_miles,
                    "duration_minutes": float(route.get("duration_minutes", 0.0)),
                    "estimated_arrival": route.get("estimated_arrival", ""),
                    "checkpoints": evaluated_cps,
                    "risk_summary": risk_summary,
                }
            )

        result = recommend_routes(normalized_routes)
        return Response(result)


class RouteHistoryListView(APIView):
    """GET /api/routes/history/"""

    def get(self, request):
        entries = PlannedRouteHistory.objects.all()[:30]
        data = [
            {
                "id": e.id,
                "origin": e.origin,
                "destination": e.destination,
                "origin_coords": {"lat": e.origin_lat, "lon": e.origin_lon},
                "destination_coords": {"lat": e.destination_lat, "lon": e.destination_lon},
                "departure_datetime": e.departure_datetime,
                "load_weight_lbs": e.load_weight_lbs,
                "checkpoint_interval_miles": e.checkpoint_interval_miles,
                "recommended_route_name": e.recommended_route_name,
                "recommended_eta_minutes": e.recommended_eta_minutes,
                "recommended_eta_display": format_duration(e.recommended_eta_minutes),
                "recommended_distance_miles": e.recommended_distance_miles,
                "recommended_average_risk": e.recommended_average_risk,
                "recommended_max_risk": e.recommended_max_risk,
                "recommendation_reason": e.recommendation_reason,
                "routes_summary": e.routes_summary,
                "created_at": e.created_at.isoformat(),
            }
            for e in entries
        ]
        return Response({"history": data})


class RouteHistoryDetailView(APIView):
    """DELETE /api/routes/history/<id>/"""

    def delete(self, request, pk: int):
        deleted, _ = PlannedRouteHistory.objects.filter(pk=pk).delete()
        if deleted == 0:
            return Response({"error": "History item not found"}, status=status.HTTP_404_NOT_FOUND)
        return Response(status=status.HTTP_204_NO_CONTENT)
