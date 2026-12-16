"""Database models for persisted route planning history."""

from django.db import models


class PlannedRouteHistory(models.Model):
    """Stores completed weather-aware truck route plans for the Route History view."""

    origin = models.CharField(max_length=255)
    destination = models.CharField(max_length=255)
    origin_lat = models.FloatField()
    origin_lon = models.FloatField()
    destination_lat = models.FloatField()
    destination_lon = models.FloatField()
    departure_datetime = models.CharField(max_length=64)
    load_weight_lbs = models.FloatField()
    checkpoint_interval_miles = models.IntegerField()
    recommended_route_name = models.CharField(max_length=255)
    recommended_eta_minutes = models.FloatField()
    recommended_distance_miles = models.FloatField()
    recommended_average_risk = models.FloatField()
    recommended_max_risk = models.CharField(max_length=32)
    recommendation_reason = models.TextField()
    routes_summary = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.origin} -> {self.destination} ({self.recommended_route_name})"
