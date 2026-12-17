"""Persistent cache model for Open-Meteo forecasts and rate-limit cooldown state."""

from django.db import models


class WeatherForecastCache(models.Model):
    """Stores Open-Meteo grid forecasts across Gunicorn workers and restarts."""

    cache_key = models.CharField(max_length=128, unique=True, db_index=True)
    payload = models.JSONField()
    expires_at = models.DateTimeField(db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "weather_forecast_cache"

    def __str__(self) -> str:
        return f"{self.cache_key} (expires {self.expires_at.isoformat()})"
