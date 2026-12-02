from __future__ import annotations

import threading
import time
from typing import Any

import requests
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search"
FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
REQUEST_TIMEOUT_SECONDS = 8
CACHE_TTL_SECONDS = 600
MAX_CACHE_ENTRIES = 256

_weather_cache: dict[str, tuple[float, dict[str, Any]]] = {}
_cache_lock = threading.Lock()


class UpstreamDataError(Exception):
    pass


def _request_json(url: str, params: dict[str, Any]) -> dict[str, Any]:
    response = requests.get(url, params=params, timeout=REQUEST_TIMEOUT_SECONDS)
    response.raise_for_status()
    payload = response.json()
    if not isinstance(payload, dict):
        raise UpstreamDataError("Weather provider returned an invalid response.")
    return payload


def _get_cached_weather(key: str) -> dict[str, Any] | None:
    now = time.monotonic()
    with _cache_lock:
        cached = _weather_cache.get(key)
        if cached is None:
            return None
        expires_at, payload = cached
        if expires_at <= now:
            del _weather_cache[key]
            return None
        return payload


def _cache_weather(key: str, payload: dict[str, Any]) -> None:
    expires_at = time.monotonic() + CACHE_TTL_SECONDS
    with _cache_lock:
        expired_keys = [
            cache_key
            for cache_key, (cached_expiry, _) in _weather_cache.items()
            if cached_expiry <= time.monotonic()
        ]
        for cache_key in expired_keys:
            del _weather_cache[cache_key]
        if len(_weather_cache) >= MAX_CACHE_ENTRIES:
            _weather_cache.pop(next(iter(_weather_cache)))
        _weather_cache[key] = (expires_at, payload)


def _forecast_section(
    forecast: dict[str, Any],
    section_name: str,
    fields: tuple[str, ...],
    required_fields: tuple[str, ...],
) -> dict[str, Any]:
    section = forecast.get(section_name)
    if not isinstance(section, dict):
        raise UpstreamDataError("Weather provider returned an incomplete forecast.")
    if any(not isinstance(section.get(field), list) for field in required_fields):
        raise UpstreamDataError("Weather provider returned an incomplete forecast.")
    return {field: section.get(field) for field in fields}


@app.get("/")
def index():
    return render_template("index.html")


@app.get("/weather")
def weather():
    raw_city = request.args.get("city", "")
    city = " ".join(raw_city.split())
    if len(city) < 2 or len(city) > 100:
        return jsonify(error="Provide a city name between 2 and 100 characters."), 400

    cache_key = city.casefold()
    cached = _get_cached_weather(cache_key)
    if cached is not None:
        return jsonify(cached)

    try:
        geocoding = _request_json(
            GEOCODING_URL,
            {"name": city, "count": 1, "language": "en", "format": "json"},
        )
        locations = geocoding.get("results")
        if not isinstance(locations, list):
            raise UpstreamDataError("Weather provider returned invalid location data.")
        if not locations:
            return jsonify(error=f"No location found for '{city}'."), 404

        location = locations[0]
        if not isinstance(location, dict) or not all(
            key in location for key in ("name", "latitude", "longitude")
        ):
            raise UpstreamDataError("Weather provider returned invalid location data.")

        forecast = _request_json(
            FORECAST_URL,
            {
                "latitude": location["latitude"],
                "longitude": location["longitude"],
                "current": (
                    "temperature_2m,relative_humidity_2m,apparent_temperature,"
                    "weather_code,surface_pressure,wind_speed_10m"
                ),
                "hourly": "temperature_2m",
                "daily": (
                    "weather_code,temperature_2m_max,temperature_2m_min,"
                    "precipitation_probability_max,sunrise,sunset"
                ),
                "forecast_days": 7,
                "timezone": "auto",
            },
        )

        current = forecast.get("current")
        if not isinstance(current, dict) or "temperature_2m" not in current:
            raise UpstreamDataError("Weather provider returned incomplete current conditions.")

        payload = {
            "city": location["name"],
            "country": location.get("country"),
            "current": current,
            "current_units": forecast.get("current_units", {}),
            "hourly": _forecast_section(
                forecast,
                "hourly",
                ("time", "temperature_2m"),
                ("time", "temperature_2m"),
            ),
            "daily": _forecast_section(
                forecast,
                "daily",
                (
                    "time",
                    "temperature_2m_max",
                    "temperature_2m_min",
                    "weather_code",
                    "precipitation_probability_max",
                    "sunrise",
                    "sunset",
                ),
                ("time", "temperature_2m_max", "temperature_2m_min"),
            ),
        }
    except requests.exceptions.Timeout:
        return jsonify(error="The weather provider timed out. Please try again."), 504
    except (ValueError, UpstreamDataError):
        return jsonify(error="The weather provider returned invalid data."), 502
    except requests.exceptions.RequestException:
        return jsonify(error="The weather provider could not be reached. Please try again."), 502

    _cache_weather(cache_key, payload)
    return jsonify(payload)


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000)
