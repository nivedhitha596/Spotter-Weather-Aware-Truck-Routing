"""Views for weather checkpoint forecasts."""

from datetime import datetime, timezone
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from .serializers import WeatherCheckpointsQuerySerializer
from .services import (
    WeatherServiceError,
    enrich_checkpoints_with_weather,
    parse_utc_datetime,
)


class WeatherCheckpointsView(APIView):
    """
    GET /api/weather/checkpoints/

    Accepts either:
      - ?lat=41.8781&lon=-87.6298&load_weight_lbs=42000&departure_time=2026-12-15T10:00:00Z
      - ?points=41.8781,-87.6298,0,2026-12-15T10:00:00Z;41.9,-88.1,25,2026-12-15T10:25:00Z
    """

    def get(self, request):
        serializer = WeatherCheckpointsQuerySerializer(data=request.query_params)
        if not serializer.is_valid():
            return Response(
                {"error": "Invalid query parameters", "details": serializer.errors},
                status=status.HTTP_400_BAD_REQUEST,
            )

        data = serializer.validated_data
        load_weight_lbs = float(data.get("load_weight_lbs", 0.0))
        forecast_hours = int(data.get("forecast_hours", 48))

        base_dt = datetime.now(timezone.utc)
        if data.get("departure_time"):
            try:
                base_dt = parse_utc_datetime(data["departure_time"])
            except ValueError:
                return Response(
                    {"error": "Invalid `departure_time` ISO 8601 format."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        checkpoints = []
        if data.get("points"):
            raw_items = [item.strip() for item in data["points"].split(";") if item.strip()]
            for idx, item in enumerate(raw_items):
                parts = [p.strip() for p in item.split(",")]
                if len(parts) < 2:
                    return Response(
                        {"error": f"Invalid checkpoint entry '{item}'. Expected lat,lon[,distance[,arrival_iso]]."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                try:
                    lat = float(parts[0])
                    lon = float(parts[1])
                    dist = float(parts[2]) if len(parts) > 2 and parts[2] else 0.0
                except ValueError:
                    return Response(
                        {"error": f"Non-numeric coordinate or distance in '{item}'."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                arrival_iso = parts[3] if len(parts) > 3 and parts[3] else base_dt.isoformat()
                checkpoints.append(
                    {
                        "index": idx,
                        "lat": lat,
                        "lon": lon,
                        "distance_from_start_miles": round(dist, 2),
                        "eta_minutes": 0.0,
                        "estimated_arrival": arrival_iso,
                    }
                )
        else:
            checkpoints.append(
                {
                    "index": 0,
                    "lat": float(data["lat"]),
                    "lon": float(data["lon"]),
                    "distance_from_start_miles": 0.0,
                    "eta_minutes": 0.0,
                    "estimated_arrival": base_dt.isoformat(),
                }
            )

        try:
            enriched = enrich_checkpoints_with_weather(
                checkpoints=checkpoints,
                load_weight_lbs=load_weight_lbs,
                base_departure_utc=base_dt,
                forecast_horizon_hours=forecast_hours,
            )
        except WeatherServiceError as exc:
            return Response(
                {"error": str(exc)},
                status=exc.status_code,
            )

        return Response(
            {
                "count": len(enriched),
                "load_weight_lbs": load_weight_lbs,
                "forecast_hours": forecast_hours,
                "checkpoints": enriched,
            }
        )
