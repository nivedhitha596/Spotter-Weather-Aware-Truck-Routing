"""Tests for Spotter routing checkpoint generation, recommendation engine, and plan API."""

from datetime import datetime, timezone
from unittest.mock import patch
from django.core.cache import cache
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from .recommendation import recommend_routes
from .services import generate_route_checkpoints


class RecommendationEngineTests(TestCase):
    def test_ranking_priority_order(self):
        routes = [
            {
                "id": "route-a",
                "name": "Route A",
                "distance_miles": 200.0,
                "duration_minutes": 180.0,
                "risk_summary": {
                    "no_travel_miles": 0.0,
                    "severe_miles": 25.0,
                    "high_miles": 0.0,
                    "average_risk": 1.4,
                    "max_risk_level": "Severe",
                },
            },
            {
                "id": "route-b",
                "name": "Route B",
                "distance_miles": 210.0,
                "duration_minutes": 190.0,
                "risk_summary": {
                    "no_travel_miles": 0.0,
                    "severe_miles": 0.0,
                    "high_miles": 50.0,
                    "average_risk": 1.6,
                    "max_risk_level": "High",
                },
            },
            {
                "id": "route-c",
                "name": "Route C",
                "distance_miles": 220.0,
                "duration_minutes": 210.0,
                "risk_summary": {
                    "no_travel_miles": 0.0,
                    "severe_miles": 0.0,
                    "high_miles": 25.0,
                    "average_risk": 1.8,
                    "max_risk_level": "High",
                },
            },
            {
                "id": "route-d",
                "name": "Route D",
                "distance_miles": 230.0,
                "duration_minutes": 240.0,
                "risk_summary": {
                    "no_travel_miles": 0.0,
                    "severe_miles": 0.0,
                    "high_miles": 25.0,
                    "average_risk": 1.5,
                    "max_risk_level": "High",
                },
            },
        ]

        result = recommend_routes(routes)
        ranked_ids = [r["id"] for r in result["ranked_routes"]]
        self.assertEqual(ranked_ids, ["route-d", "route-c", "route-b", "route-a"])
        self.assertEqual(result["recommendation"]["recommended_route_id"], "route-d")

    def test_ranking_tiebreaker_shortest_travel_time(self):
        routes = [
            {
                "id": "slow",
                "name": "Route Slow",
                "distance_miles": 300.0,
                "duration_minutes": 320.0,
                "risk_summary": {
                    "no_travel_miles": 0.0,
                    "severe_miles": 0.0,
                    "high_miles": 0.0,
                    "average_risk": 1.0,
                    "max_risk_level": "Low",
                },
            },
            {
                "id": "fast",
                "name": "Route Fast",
                "distance_miles": 280.0,
                "duration_minutes": 250.0,
                "risk_summary": {
                    "no_travel_miles": 0.0,
                    "severe_miles": 0.0,
                    "high_miles": 0.0,
                    "average_risk": 1.0,
                    "max_risk_level": "Low",
                },
            },
        ]
        result = recommend_routes(routes)
        self.assertEqual(result["recommendation"]["recommended_route_id"], "fast")
        self.assertIn("shortest travel time", result["recommendation"]["reason"].lower())

    def test_recommend_endpoint_recalculates_with_load(self):
        client = APIClient()
        payload = {
            "load_weight_lbs": 45000,
            "routes": [
                {
                    "id": "route-1",
                    "name": "Route 1",
                    "distance_miles": 50.0,
                    "duration_minutes": 50.0,
                    "checkpoint_interval_miles": 25,
                    "checkpoints": [
                        {"distance_from_start_miles": 0, "wind_mph": 38, "rain_in_hr": 0, "snow_in_hr": 0},
                        {"distance_from_start_miles": 50, "wind_mph": 15, "rain_in_hr": 0, "snow_in_hr": 0},
                    ],
                },
                {
                    "id": "route-2",
                    "name": "Route 2",
                    "distance_miles": 60.0,
                    "duration_minutes": 60.0,
                    "checkpoint_interval_miles": 25,
                    "checkpoints": [
                        {"distance_from_start_miles": 0, "wind_mph": 28, "rain_in_hr": 0, "snow_in_hr": 0},
                        {"distance_from_start_miles": 60, "wind_mph": 10, "rain_in_hr": 0, "snow_in_hr": 0},
                    ],
                },
            ],
        }
        resp = client.post("/api/routes/recommend/", payload, format="json")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["recommendation"]["recommended_route_id"], "route-2")


class CheckpointAndPlanApiTests(TestCase):
    def setUp(self):
        cache.clear()

    def test_generate_route_checkpoints_intervals(self):
        geometry = {
            "type": "LineString",
            "coordinates": [[-87.6298, 41.8781], [-88.6298, 41.8781]],
        }
        dep = datetime(2026, 12, 15, 10, 0, tzinfo=timezone.utc)
        cps = generate_route_checkpoints(
            geometry=geometry,
            total_distance_miles=50.0,
            duration_seconds=3600.0,
            departure_dt_utc=dep,
            interval_miles=25,
        )
        distances = [cp["distance_from_start_miles"] for cp in cps]
        self.assertEqual(distances, [0.0, 25.0, 50.0])
        self.assertEqual(cps[-1]["eta_minutes"], 60.0)

    @override_settings(MAPBOX_ACCESS_TOKEN="")
    def test_missing_mapbox_token_returns_503(self):
        client = APIClient()
        resp = client.post(
            "/api/routes/plan/",
            {
                "origin": "Chicago, IL",
                "destination": "Minneapolis, MN",
                "departure_date": "2026-12-15",
                "departure_time": "10:00",
                "load_weight_lbs": 25000,
                "checkpoint_interval_miles": 25,
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 503)
        self.assertIn("MAPBOX_ACCESS_TOKEN", resp.data["error"])

    @patch("weather.services._fetch_open_meteo_batch")
    @patch("routing.views.fetch_alternative_routes")
    @patch("routing.views.resolve_place_coordinates")
    def test_plan_route_full_pipeline_chicago_to_minneapolis(
        self, mock_resolve, mock_directions, mock_weather
    ):
        mock_resolve.side_effect = lambda text, coords=None: (
            ("Chicago, Illinois, United States", 41.8781, -87.6298)
            if "Chicago" in text
            else ("Minneapolis, Minnesota, United States", 44.9778, -93.2650)
        )
        mock_directions.return_value = [
            {
                "id": "route-1",
                "name": "Route 1",
                "summary": "Via I-90 W",
                "color": "#0D9488",
                "distance_miles": 408.0,
                "duration_seconds": 21600.0,
                "duration_minutes": 360.0,
                "geometry": {
                    "type": "LineString",
                    "coordinates": [[-87.6298, 41.8781], [-90.5, 43.4], [-93.265, 44.9778]],
                },
            },
            {
                "id": "route-2",
                "name": "Route 2",
                "summary": "Via I-94 W",
                "color": "#2563EB",
                "distance_miles": 415.0,
                "duration_seconds": 22200.0,
                "duration_minutes": 370.0,
                "geometry": {
                    "type": "LineString",
                    "coordinates": [[-87.6298, 41.8781], [-89.4, 43.07], [-93.265, 44.9778]],
                },
            },
            {
                "id": "route-3",
                "name": "Route 3",
                "summary": "Via US-52 N",
                "color": "#D97706",
                "distance_miles": 430.0,
                "duration_seconds": 24000.0,
                "duration_minutes": 400.0,
                "geometry": {
                    "type": "LineString",
                    "coordinates": [[-87.6298, 41.8781], [-91.2, 43.8], [-93.265, 44.9778]],
                },
            },
        ]

        def fake_weather(coords):
            return [
                {
                    "hourly_units": {"snowfall": "inch"},
                    "hourly": {
                        "time": ["2026-12-15T10:00", "2026-12-15T16:00"],
                        "temperature_2m": [28.0, 26.0],
                        "precipitation": [0.0, 0.0],
                        "rain": [0.0, 0.0],
                        "snowfall": [0.0, 0.0],
                        "wind_speed_10m": [14.0, 18.0],
                        "wind_gusts_10m": [20.0, 24.0],
                        "wind_direction_10m": [270.0, 280.0],
                        "weather_code": [1, 2],
                    },
                }
                for _ in coords
            ]

        mock_weather.side_effect = fake_weather

        client = APIClient()
        resp = client.post(
            "/api/routes/plan/",
            {
                "origin": "Chicago, IL",
                "destination": "Minneapolis, MN",
                "departure_date": "2026-12-15",
                "departure_time": "10:00",
                "load_weight_lbs": 25000,
                "checkpoint_interval_miles": 50,
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(len(resp.data["routes"]), 3)
        # Consolidated single weather batch call across all 3 routes
        self.assertEqual(mock_weather.call_count, 1)
        self.assertEqual(resp.data["recommendation"]["recommended_route_id"], "route-1")
        # History persisted
        hist = client.get("/api/routes/history/")
        self.assertEqual(hist.status_code, 200)
        self.assertEqual(len(hist.data["history"]), 1)

        # Repeat click with identical parameters hits route plan cache (0 extra calls)
        resp2 = client.post(
            "/api/routes/plan/",
            {
                "origin": "Chicago, IL",
                "destination": "Minneapolis, MN",
                "departure_date": "2026-12-15",
                "departure_time": "10:00",
                "load_weight_lbs": 25000,
                "checkpoint_interval_miles": 50,
            },
            format="json",
        )
        self.assertEqual(resp2.status_code, 200)
        self.assertEqual(mock_weather.call_count, 1)
        self.assertEqual(mock_directions.call_count, 1)

    @patch("weather.services._fetch_open_meteo_batch")
    @patch("routing.views.fetch_alternative_routes")
    @patch("routing.views.resolve_place_coordinates")
    def test_plan_route_handles_open_meteo_429_gracefully_without_fake_weather(
        self, mock_resolve, mock_directions, mock_weather
    ):
        from weather.services import WeatherServiceError

        mock_resolve.side_effect = lambda text, coords=None: (
            ("Chicago, Illinois, United States", 41.8781, -87.6298)
            if "Chicago" in text
            else ("Minneapolis, Minnesota, United States", 44.9778, -93.2650)
        )
        mock_directions.return_value = [
            {
                "id": "route-1",
                "name": "Route 1",
                "summary": "Via I-90 W",
                "color": "#0D9488",
                "distance_miles": 408.0,
                "duration_seconds": 21600.0,
                "duration_minutes": 360.0,
                "geometry": {
                    "type": "LineString",
                    "coordinates": [[-87.6298, 41.8781], [-93.265, 44.9778]],
                },
            },
            {
                "id": "route-2",
                "name": "Route 2",
                "summary": "Via I-94 W",
                "color": "#2563EB",
                "distance_miles": 415.0,
                "duration_seconds": 22200.0,
                "duration_minutes": 370.0,
                "geometry": {
                    "type": "LineString",
                    "coordinates": [[-87.6298, 41.8781], [-93.265, 44.9778]],
                },
            },
            {
                "id": "route-3",
                "name": "Route 3",
                "summary": "Via US-52 N",
                "color": "#D97706",
                "distance_miles": 430.0,
                "duration_seconds": 24000.0,
                "duration_minutes": 400.0,
                "geometry": {
                    "type": "LineString",
                    "coordinates": [[-87.6298, 41.8781], [-93.265, 44.9778]],
                },
            },
        ]
        mock_weather.side_effect = WeatherServiceError(
            "Open-Meteo weather API rate limit exceeded (HTTP 429). Please wait ~60s and try again.",
            status_code=429,
        )

        client = APIClient()
        resp = client.post(
            "/api/routes/plan/",
            {
                "origin": "Chicago, IL",
                "destination": "Minneapolis, MN",
                "departure_date": "2026-12-16",
                "departure_time": "10:00",
                "load_weight_lbs": 25000,
                "checkpoint_interval_miles": 50,
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(len(resp.data["routes"]), 3)
        self.assertEqual(resp.data["weather_status"], "unavailable")
        self.assertIn("429", resp.data["weather_warning"])

        # Never fabricate weather readings or classify unavailable routes as Low/safe
        first_route = resp.data["routes"][0]
        self.assertFalse(first_route["risk_summary"]["weather_available"])
        self.assertEqual(first_route["risk_summary"]["max_risk_level"], "Unavailable")
        self.assertIsNone(first_route["risk_summary"]["severe_miles"])
        self.assertIsNone(first_route["risk_summary"]["average_risk"])
        self.assertFalse(first_route["is_recommended"])
        self.assertIsNone(first_route["checkpoints"][0]["wind_mph"])
        self.assertEqual(first_route["checkpoints"][0]["risk_level"], "Unavailable")

        # Should not save unverified unavailable-weather plans into Route History
        self.assertIsNone(resp.data["plan_id"])
        hist = client.get("/api/routes/history/")
        self.assertEqual(len(hist.data["history"]), 0)
