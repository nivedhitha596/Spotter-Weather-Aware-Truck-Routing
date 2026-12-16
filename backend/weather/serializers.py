"""Serializers for weather checkpoint endpoints."""

from rest_framework import serializers


class WeatherCheckpointsQuerySerializer(serializers.Serializer):
    points = serializers.CharField(
        required=False,
        help_text="Semicolon-separated checkpoints: lat,lon[,distance_miles[,arrival_iso]]",
    )
    lat = serializers.FloatField(required=False, min_value=-90.0, max_value=90.0)
    lon = serializers.FloatField(required=False, min_value=-180.0, max_value=180.0)
    departure_time = serializers.CharField(required=False)
    load_weight_lbs = serializers.FloatField(
        required=False, default=0.0, min_value=0.0, max_value=200000.0
    )
    forecast_hours = serializers.IntegerField(
        required=False, default=48, min_value=1, max_value=72
    )

    def validate(self, attrs):
        has_points = bool(attrs.get("points"))
        has_single = attrs.get("lat") is not None and attrs.get("lon") is not None
        if not has_points and not has_single:
            raise serializers.ValidationError(
                "Provide either `points` (lat,lon;...) or both `lat` and `lon`."
            )
        return attrs
