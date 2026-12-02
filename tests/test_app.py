import unittest
from unittest.mock import Mock, patch

import requests

import app as weather_app


def upstream_response(payload):
    response = Mock()
    response.raise_for_status.return_value = None
    response.json.return_value = payload
    return response


class WeatherRouteTests(unittest.TestCase):
    def setUp(self):
        self.client = weather_app.app.test_client()
        with weather_app._cache_lock:
            weather_app._weather_cache.clear()

    @patch("app.requests.get")
    def test_weather_returns_forecast_for_city(self, get):
        get.side_effect = [
            upstream_response(
                {
                    "results": [
                        {
                            "name": "London",
                            "country": "United Kingdom",
                            "latitude": 51.5,
                            "longitude": -0.12,
                        }
                    ]
                }
            ),
            upstream_response(
                {
                    "current": {"temperature_2m": 14, "weather_code": 2},
                    "current_units": {"temperature_2m": "°C"},
                    "hourly": {"time": ["2026-12-01T10:00"], "temperature_2m": [14]},
                    "daily": {
                        "time": ["2026-12-01"],
                        "temperature_2m_max": [16],
                        "temperature_2m_min": [9],
                        "weather_code": [2],
                    },
                }
            ),
        ]

        response = self.client.get("/weather?city=London")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["city"], "London")
        self.assertEqual(response.json["current"]["temperature_2m"], 14)
        self.assertEqual(len(response.json["hourly"]["time"]), 1)
        self.assertEqual(len(response.json["daily"]["time"]), 1)
        self.assertEqual(get.call_count, 2)

        cached_response = self.client.get("/weather?city=London")
        self.assertEqual(cached_response.status_code, 200)
        self.assertEqual(get.call_count, 2)

    @patch("app.requests.get")
    def test_weather_rejects_missing_city_without_upstream_request(self, get):
        response = self.client.get("/weather")

        self.assertEqual(response.status_code, 400)
        self.assertIn("error", response.json)
        get.assert_not_called()

    @patch("app.requests.get")
    def test_weather_returns_not_found_for_unknown_city(self, get):
        get.return_value = upstream_response({"results": []})

        response = self.client.get("/weather?city=Unknownville")

        self.assertEqual(response.status_code, 404)
        self.assertIn("No location found", response.json["error"])
        get.assert_called_once()

    @patch("app.requests.get", side_effect=requests.exceptions.Timeout)
    def test_weather_reports_upstream_timeout(self, _get):
        response = self.client.get("/weather?city=London")

        self.assertEqual(response.status_code, 504)
        self.assertIn("timed out", response.json["error"])


if __name__ == "__main__":
    unittest.main()
