from django.urls import path
from .views import WeatherCheckpointsView

urlpatterns = [
    path("checkpoints/", WeatherCheckpointsView.as_view(), name="weather-checkpoints"),
]
