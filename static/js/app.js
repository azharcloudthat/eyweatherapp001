const form = document.querySelector("#search-form");
const cityInput = document.querySelector("#city-input");
const searchButton = document.querySelector("#search-btn");
const statusMessage = document.querySelector("#status");
const results = document.querySelector("#results");
const featureStrip = document.querySelector(".feature-strip");
const chartCanvas = document.querySelector("#hourly-chart");

let hourlyChart;

const weatherDescriptions = {
  0: "Clear sky",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Fog",
  48: "Rime fog",
  51: "Light drizzle",
  53: "Drizzle",
  55: "Heavy drizzle",
  61: "Light rain",
  63: "Rain",
  65: "Heavy rain",
  71: "Light snow",
  73: "Snow",
  75: "Heavy snow",
  80: "Rain showers",
  81: "Heavy rain showers",
  82: "Violent rain showers",
  95: "Thunderstorm",
  96: "Thunderstorm with hail",
  99: "Heavy thunderstorm with hail",
};

function setStatus(message) {
  statusMessage.textContent = message;
  statusMessage.hidden = !message;
}

function firstValue(source, keys) {
  for (const key of keys) {
    if (source?.[key] !== undefined && source[key] !== null) {
      return source[key];
    }
  }
}

function temperatureLabel(value, unit) {
  if (value === undefined || value === null || !Number.isFinite(Number(value))) {
    return "--";
  }
  return `${Math.round(Number(value))}${unit}`;
}

function describeWeather(code) {
  return weatherDescriptions[Number(code)] ?? "Conditions unavailable";
}

function renderCurrent(data, city) {
  const current = data.current ?? data.current_weather ?? {};
  const unit = data.current_units?.temperature_2m ?? data.units?.temperature ?? "°C";
  const units = data.current_units ?? {};
  const temperature = firstValue(current, ["temperature_2m", "temperature", "temp"]);
  const weatherCode = firstValue(current, ["weather_code", "weathercode", "weatherCode"]);
  const locationName = data.city ?? data.location?.name ?? data.name ?? city;

  document.querySelector("#location-name").textContent = locationName;
  document.querySelector("#current-description").textContent = describeWeather(weatherCode);
  document.querySelector("#current-temp").textContent = temperatureLabel(temperature, unit);

  const detailValues = [
    [
      "Feels like",
      firstValue(current, ["apparent_temperature", "feels_like"]),
      units.apparent_temperature ?? unit,
    ],
    [
      "Humidity",
      firstValue(current, ["relative_humidity_2m", "humidity"]),
      units.relative_humidity_2m ?? "%",
    ],
    [
      "Wind",
      firstValue(current, ["wind_speed_10m", "windspeed", "wind_speed"]),
      units.wind_speed_10m ?? "km/h",
    ],
    [
      "Pressure",
      firstValue(current, ["surface_pressure", "pressure"]),
      units.surface_pressure ?? "hPa",
    ],
  ];
  const details = document.querySelector("#current-details");
  details.replaceChildren();

  for (const [label, value, unitLabel] of detailValues) {
    if (value === undefined || value === null) {
      continue;
    }
    const item = document.createElement("li");
    const formattedValue = Number.isFinite(Number(value))
      ? Number(value).toLocaleString(undefined, { maximumFractionDigits: 1 })
      : value;
    const separator = unitLabel === "%" ? "" : " ";
    item.textContent = `${label}: ${formattedValue}${separator}${unitLabel}`;
    details.append(item);
  }
}

function getHourlySeries(hourly) {
  if (Array.isArray(hourly)) {
    return hourly
      .slice(0, 24)
      .filter((entry) => entry && entry.time && Number.isFinite(Number(entry.temperature)))
      .map((entry) => ({ time: entry.time, temperature: Number(entry.temperature) }));
  }

  const times = hourly?.time ?? [];
  const temperatures = hourly?.temperature_2m ?? hourly?.temperature ?? [];
  return times
    .slice(0, 24)
    .map((time, index) => ({ time, temperature: Number(temperatures[index]) }))
    .filter((entry) => entry.time && Number.isFinite(entry.temperature));
}

function formatHour(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : date.toLocaleTimeString([], { hour: "numeric" });
}

function renderHourly(hourly) {
  const series = getHourlySeries(hourly);
  if (hourlyChart) {
    hourlyChart.destroy();
  }
  hourlyChart = new Chart(chartCanvas, {
    type: "line",
    data: {
      labels: series.map((entry) => formatHour(entry.time)),
      datasets: [{
        data: series.map((entry) => entry.temperature),
        borderColor: "#a99a00",
        backgroundColor: "rgba(255, 230, 0, 0.18)",
        borderWidth: 3,
        fill: true,
        tension: 0.35,
        pointRadius: 2,
        pointHoverRadius: 5,
        pointBackgroundColor: "#292930",
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { display: false }, ticks: { maxTicksLimit: 8 } },
        y: {
          grid: { color: "rgba(113, 113, 122, 0.14)" },
          ticks: { callback: (value) => `${value}°` },
        },
      },
    },
  });
}

function getDailyForecast(daily) {
  if (Array.isArray(daily)) {
    return daily.slice(0, 7);
  }

  const dates = daily?.time ?? [];
  const highs = daily?.temperature_2m_max ?? daily?.temperature_max ?? [];
  const lows = daily?.temperature_2m_min ?? daily?.temperature_min ?? [];
  const codes = daily?.weather_code ?? daily?.weathercode ?? [];
  return dates.slice(0, 7).map((date, index) => ({
    date,
    high: highs[index],
    low: lows[index],
    code: codes[index],
  }));
}

function renderDaily(daily, unit) {
  const cards = document.querySelector("#daily-cards");
  cards.replaceChildren();

  for (const forecast of getDailyForecast(daily)) {
    const dateValue = forecast.date ?? forecast.time;
    const high = firstValue(forecast, ["high", "temperature_2m_max", "temperature_max"]);
    const low = firstValue(forecast, ["low", "temperature_2m_min", "temperature_min"]);
    const code = firstValue(forecast, ["code", "weather_code", "weathercode"]);
    const card = document.createElement("article");
    const day = document.createElement("strong");
    const condition = document.createElement("p");
    const temperatures = document.createElement("p");

    const date = new Date(dateValue);
    day.textContent = Number.isNaN(date.getTime())
      ? String(dateValue ?? "Forecast")
      : date.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
    condition.textContent = describeWeather(code);
    temperatures.textContent = `${temperatureLabel(high, unit)} / ${temperatureLabel(low, unit)}`;
    card.append(day, condition, temperatures);
    cards.append(card);
  }
}

async function loadWeather(city) {
  setStatus(`Loading weather for ${city}...`);
  searchButton.disabled = true;

  try {
    const response = await fetch(`/weather?city=${encodeURIComponent(city)}`, {
      headers: { Accept: "application/json" },
    });
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error ?? data.message ?? `Weather request failed (${response.status}).`);
    }
    if (!data || typeof data !== "object" || !data.current && !data.current_weather) {
      throw new Error("The weather response did not include current conditions.");
    }

    const unit = data.current_units?.temperature_2m ?? data.units?.temperature ?? "°C";
    renderCurrent(data, city);
    renderHourly(data.hourly ?? []);
    renderDaily(data.daily ?? [], unit);
    results.hidden = false;
    featureStrip.hidden = true;
    setStatus("");
  } catch (error) {
    setStatus(error instanceof Error ? error.message : "Unable to load weather.");
  } finally {
    searchButton.disabled = false;
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const city = cityInput.value.trim();
  if (city) {
    void loadWeather(city);
  }
});

document.querySelectorAll("[data-city]").forEach((button) => {
  button.addEventListener("click", () => {
    const city = button.dataset.city;
    cityInput.value = city;
    void loadWeather(city);
  });
});
