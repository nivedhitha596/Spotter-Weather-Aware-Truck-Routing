"""
URL configuration for Spotter backend.
"""

from django.contrib import admin
from django.urls import include, path
from rest_framework.decorators import api_view
from rest_framework.response import Response
from django.conf import settings


@api_view(["GET"])
def health_check(request):
    """Return service health and configuration status without leaking secrets."""
    return Response(
        {
            "status": "ok",
            "service": "spotter-backend",
            "mapbox_configured": bool(settings.MAPBOX_ACCESS_TOKEN),
            "open_meteo_url": settings.OPEN_METEO_BASE_URL,
        }
    )


urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/health/", health_check, name="health-check"),
    path("api/routes/", include("routing.urls")),
    path("api/weather/", include("weather.urls")),
]
