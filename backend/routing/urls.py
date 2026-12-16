from django.urls import path
from .views import (
    GeocodeSearchView,
    PlanRouteView,
    RecommendRoutesView,
    RouteHistoryDetailView,
    RouteHistoryListView,
)

urlpatterns = [
    path("geocode/", GeocodeSearchView.as_view(), name="routes-geocode"),
    path("plan/", PlanRouteView.as_view(), name="routes-plan"),
    path("recommend/", RecommendRoutesView.as_view(), name="routes-recommend"),
    path("history/", RouteHistoryListView.as_view(), name="routes-history"),
    path("history/<int:pk>/", RouteHistoryDetailView.as_view(), name="routes-history-detail"),
]
