"""Tests for weather checkpoint endpoint, caching, unit conversion, and 429 handling."""

from unittest.mock import Mock, patch
import requests
from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from weather.services import OPEN_METEO_CACHE_TTL_SECONDS, _fetch_open_meteo_batch


class WeatherCheckpointsApiTests(TestCase):
    def setUp(self):
        cache.clear()

    @patch("weather.services._fetch_open_meteo_batch")
    def test_weather_checkpoints_endpoint(self, mock_fetch):
        mock_fetch.return_value = [
            {
                "hourly_units": {"snowfall": "inch"},
                "hourly": {
                    "time": [
                        "2026-12-15T10:00",
                        "2026-12-15T11:00",
                        "2026-12-15T12:00",
                    ],
                    "temperature_2m": [34.0, 33.0, 32.0],
                    "precipitation": [0.0, 0.2, 0.0],
                    "rain": [0.0, 0.2, 0.0],
                    "snowfall": [0.0, 0.0, 0.0],
                    "wind_speed_10m": [18.0, 38.0, 12.0],
                    "wind_gusts_10m": [22.0, 44.0, 16.0],
                    "wind_direction_10m": [270.0, 280.0, 260.0],
                    "weather_code": [1, 63, 2],
                },
            }
        ]
        client = APIClient()
        resp = client.get(
            "/api/weather/checkpoints/",
            {
                "lat": 41.8781,
                "lon": -87.6298,
                "departure_time": "2026-12-15T11:00:00Z",
                "load_weight_lbs": 42000,
                "forecast_hours": 2,
            },
        )
        self.assertEqual(resp.status_code, 200)
        cp = resp.data["checkpoints"][0]
        self.assertEqual(cp["risk_level"], "Severe")
        self.assertTrue(cp["load_adjusted"])
        self.assertEqual(len(cp["hourly_forecast"]), 3)

    @patch("weather.services._fetch_open_meteo_batch")
    def test_snowfall_cm_to_inch_conversion(self, mock_fetch):
        mock_fetch.return_value = [
            {
                "hourly_units": {"snowfall": "cm"},
                "hourly": {
                    "time": ["2026-12-15T10:00"],
                    "temperature_2m": [24.0],
                    "precipitation": [0.2],
                    "rain": [0.0],
                    "snowfall": [5.08],
                    "wind_speed_10m": [10.0],
                    "wind_gusts_10m": [15.0],
                    "wind_direction_10m": [0.0],
                    "weather_code": [75],
                },
            }
        ]
        client = APIClient()
        resp = client.get(
            "/api/weather/checkpoints/",
            {"lat": 44.9778, "lon": -93.2650, "departure_time": "2026-12-15T10:00:00Z"},
        )
        self.assertEqual(resp.status_code, 200)
        cp = resp.data["checkpoints"][0]
        self.assertAlmostEqual(cp["snow_in_hr"], 2.0, places=2)
        self.assertEqual(cp["snow_risk"], "Severe")
        self.assertEqual(cp["risk_level"], "Severe")

    @patch("weather.services.requests.get")
    def test_grid_deduplication_and_cross_request_cache_reuse(self, mock_get):
        mock_resp = Mock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "hourly_units": {"snowfall": "inch"},
            "hourly": {"time": ["2026-12-15T10:00"]},
        }
        mock_get.return_value = mock_resp

        # Two coordinates within the same 0.25-deg weather grid cell trigger only 1 HTTP call
        out1 = _fetch_open_meteo_batch([(41.88, -87.63), (41.93, -87.66)])
        self.assertEqual(len(out1), 2)
        self.assertEqual(mock_get.call_count, 1)

        # Calling again across requests hits L1 cache with 0 additional HTTP calls
        out2 = _fetch_open_meteo_batch([(41.88, -87.63)])
        self.assertEqual(len(out2), 1)
        self.assertEqual(mock_get.call_count, 1)

        # Even after clearing LocMemCache (simulating another Gunicorn worker), DB L2 cache reuses it
        cache.clear()
        out3 = _fetch_open_meteo_batch([(41.88, -87.63)])
        self.assertEqual(len(out3), 1)
        self.assertEqual(mock_get.call_count, 1)

    @patch("weather.services.time.sleep")
    @patch("weather.services.requests.get")
    def test_open_meteo_429_retry_after_and_cooldown_circuit_breaker(self, mock_get, mock_sleep):
        mock_resp = Mock()
        mock_resp.status_code = 429
        mock_resp.headers = {"Retry-After": "45"}
        mock_resp.json.return_value = {"reason": "Minutely API request limit exceeded."}
        mock_resp.raise_for_status.side_effect = requests.HTTPError(
            "429 Too Many Requests", response=mock_resp
        )
        mock_get.return_value = mock_resp

        client = APIClient()
        # Retry-After > 3s fails fast after 1 attempt and activates cooldown
        resp1 = client.get("/api/weather/checkpoints/", {"lat": 40.0, "lon": -90.0})
        self.assertEqual(resp1.status_code, 429)
        self.assertIn("rate limit", resp1.data["error"].lower())
        self.assertEqual(mock_get.call_count, 1)

        # Subsequent request during active cooldown fails immediately with 0 Open-Meteo calls
        resp2 = client.get("/api/weather/checkpoints/", {"lat": 42.0, "lon": -88.0})
        self.assertEqual(resp2.status_code, 429)
        self.assertEqual(mock_get.call_count, 1)

    @patch("weather.services.time.sleep")
    @patch("weather.services.requests.get")
    def test_open_meteo_brief_retry_after_recovery(self, mock_get, mock_sleep):
        resp_429 = Mock()
        resp_429.status_code = 429
        resp_429.headers = {"Retry-After": "1"}

        resp_ok = Mock()
        resp_ok.status_code = 200
        resp_ok.json.return_value = {
            "hourly_units": {"snowfall": "inch"},
            "hourly": {"time": ["2026-12-15T10:00"]},
        }

        mock_get.side_effect = [resp_429, resp_ok]
        out = _fetch_open_meteo_batch([(43.1, -89.4)])
        self.assertEqual(len(out), 1)
        self.assertEqual(mock_get.call_count, 2)
        mock_sleep.assert_called_once_with(1.0)

    @patch("weather.services.requests.get")
    def test_minimal_variables_ttl_and_diagnostic_logging(self, mock_get):
        self.assertEqual(OPEN_METEO_CACHE_TTL_SECONDS, 3600)

        mock_resp = Mock()
        mock_resp.status_code = 200
        mock_resp.headers = {}
        mock_resp.json.return_value = {
            "hourly_units": {"snowfall": "inch"},
            "hourly": {"time": ["2026-12-15T10:00"]},
        }
        mock_get.return_value = mock_resp

        with self.assertLogs("weather.services", level="INFO") as logs:
            _fetch_open_meteo_batch([(41.88, -87.63)])
            _fetch_open_meteo_batch([(41.88, -87.63)])

        sent_params = mock_get.call_args.kwargs["params"]
        hourly_fields = sent_params["hourly"].split(",")
        self.assertNotIn("wind_gusts_10m", hourly_fields)
        self.assertNotIn("wind_direction_10m", hourly_fields)
        self.assertEqual(sent_params["forecast_days"], 4)

        joined_logs = "\n".join(logs.output)
        self.assertIn("weather_cache_summary", joined_logs)
        self.assertIn("open_meteo_response", joined_logs)
        self.assertIn("l1_hits=1", joined_logs)
