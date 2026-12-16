"""Serializers for routing endpoints."""

from rest_framework import serializers


class CoordinatesSerializer(serializers.Serializer):
    lat = serializers.FloatField(min_value=-90.0, max_value=90.0)
    lon = serializers.FloatField(min_value=-180.0, max_value=180.0)


class RoutePlanRequestSerializer(serializers.Serializer):
    origin = serializers.CharField(max_length=255)
    destination = serializers.CharField(max_length=255)
    origin_coords = CoordinatesSerializer(required=False)
    destination_coords = CoordinatesSerializer(required=False)
    departure_date = serializers.DateField()
    departure_time = serializers.TimeField()
    timezone_offset_minutes = serializers.IntegerField(
        required=False, default=0, min_value=-840, max_value=840
    )
    load_weight_lbs = serializers.FloatField(min_value=0.0, max_value=200000.0)
    checkpoint_interval_miles = serializers.ChoiceField(choices=[10, 25, 50])


class RouteRecommendRequestSerializer(serializers.Serializer):
    routes = serializers.ListField(
        child=serializers.DictField(),
        min_length=1,
    )
    load_weight_lbs = serializers.FloatField(
        required=False, default=0.0, min_value=0.0, max_value=200000.0
    )
