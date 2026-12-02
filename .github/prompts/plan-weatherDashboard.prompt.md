## Plan: Flask + Open-Meteo Weather Dashboard

The workspace `c:\copilot` is empty. The plan is a Flask backend that proxies Open-Meteo, with a vanilla HTML/CSS/JS frontend. Open-Meteo needs no API key.

**Steps**
1. **Backend setup.** Create `requirements.txt` (Flask, requests) and `app.py`.
2. **Routes** (*depends on 1*):
   - `/` serves the dashboard page.
   - `/api/search?q=` calls the Open-Meteo geocoding API (`geocoding-api.open-meteo.com/v1/search`) and returns name, country, lat and lon.
   - `/api/weather?lat=&lon=&units=metric|imperial` calls `api.open-meteo.com/v1/forecast`. It requests current conditions (temperature, apparent temperature, humidity, wind, pressure, weather code), hourly temperature and precipitation, and 7-day daily max/min, precipitation, sunrise and sunset. It returns a trimmed JSON response.
   - Both API routes validate their input, handle timeouts and upstream errors with JSON error responses, and use a short in-memory TTL cache.
3. **Frontend** (*parallel with 2*):
   - `templates/index.html` holds the search box, units toggle, current-weather card, hourly chart and 7-day forecast cards.
   - `static/style.css` provides a responsive grid layout and a clean card design.
   - `static/app.js` handles debounced city search suggestions, fetching weather, rendering, the Chart.js (CDN) hourly temperature chart, a WMO weather-code to icon/description map, and loading and error states. It also saves the last city in `localStorage`.
4. **Default state.** On first load, show a default city, or use browser geolocation if the user allows it.

**Project structure**
```
copilot/
├── app.py                  # entry point: creates the app and runs it
├── config.py               # base URLs, timeouts, cache TTL, default city
├── requirements.txt
├── .gitignore              # .venv, __pycache__, .env
├── README.md
├── weather/                # backend package
│   ├── __init__.py         # create_app() factory, registers blueprint
│   ├── routes.py           # "/", "/api/search", "/api/weather"
│   ├── services.py         # Open-Meteo calls, response trimming
│   ├── cache.py            # in-memory TTL cache
│   └── validators.py       # q, lat, lon, units checks
├── templates/
│   └── index.html
├── static/
│   ├── css/
│   │   └── style.css
│   └── js/
│       ├── app.js          # init, event wiring
│       ├── api.js          # fetch wrappers for /api/*
│       ├── render.js       # DOM updates and Chart.js chart
│       └── weatherCodes.js # WMO code to icon and description map
└── tests/
    ├── test_routes.py      # Flask test client, upstream mocked
    ├── test_validators.py
    └── test_services.py
```
`routes.py` handles HTTP only and `services.py` owns the Open-Meteo logic, so upstream calls are easy to mock. The JS modules load via `<script type="module">`, so no bundler is needed.

**Architecture diagram**
```mermaid
flowchart LR
    subgraph Browser["Browser (Frontend)"]
        HTML["index.html"]
        CSS["style.css"]
        JS["app.js<br/>search, render, units toggle"]
        Chart["Chart.js (CDN)"]
        LS[("localStorage<br/>last city")]
        HTML --- CSS
        HTML --- JS
        JS --> Chart
        JS <--> LS
    end

    subgraph Server["Flask Backend"]
        R0["GET /"]
        R1["GET /api/search"]
        R2["GET /api/weather"]
        V["Input validation"]
        C[("In-memory TTL cache")]
        U["Upstream client (requests)"]
        R1 --> V
        R2 --> V
        V --> C
        C --> U
    end

    subgraph OM["Open-Meteo (no API key)"]
        G["Geocoding API<br/>geocoding-api.open-meteo.com"]
        F["Forecast API<br/>api.open-meteo.com"]
    end

    Browser -- "page load" --> R0
    JS -- "HTTP GET (JSON)" --> R1
    JS -- "HTTP GET (JSON)" --> R2
    U -- "city lookup" --> G
    U -- "forecast" --> F
```

**Data flow diagram**
```mermaid
sequenceDiagram
    actor User
    participant UI as Browser (app.js)
    participant API as Flask API
    participant Cache as TTL Cache
    participant Geo as Open-Meteo Geocoding
    participant Wx as Open-Meteo Forecast

    User->>UI: Type city name
    UI->>UI: Debounce input
    UI->>API: GET /api/search?q=London
    API->>API: Validate q
    API->>Cache: Lookup search:london
    alt cache miss
        API->>Geo: GET /v1/search?name=London
        Geo-->>API: Matches (name, country, lat, lon)
        API->>Cache: Store result
    end
    API-->>UI: JSON suggestions
    User->>UI: Select a suggestion
    UI->>API: GET /api/weather?lat&lon&units
    API->>API: Validate lat, lon, units
    API->>Cache: Lookup weather:lat,lon,units
    alt cache miss
        API->>Wx: GET /v1/forecast (current, hourly, daily)
        Wx-->>API: Raw forecast JSON
        API->>API: Trim and normalize response
        API->>Cache: Store result
    end
    API-->>UI: JSON (current, hourly, daily)
    UI->>UI: Map weather code to icon and text
    UI->>User: Render current card, hourly chart, 7-day cards
    UI->>UI: Save city to localStorage

    Note over API,UI: Upstream timeout or error returns a JSON error and the UI shows an error state.
```

| Stage | Input | Processing | Output |
|---|---|---|---|
| Search | City text | Debounce, validate, geocode | Locations (name, country, lat, lon) |
| Weather | lat, lon, units | Validate, check cache, fetch forecast, trim | Current, hourly (24h) and daily (7-day) JSON |
| Render | Weather JSON | Weather-code mapping, Chart.js, DOM update | Dashboard UI |
| Persist | Selected city | Write to `localStorage` | Restored on next visit |

**Verification**
1. Create a venv, run `pip install -r requirements.txt`, then `python app.py`.
2. Call `/api/search?q=London` and `/api/weather?lat=51.5&lon=-0.12` and check the JSON.
3. In the browser, search for a city, toggle units, and confirm the chart and 7-day cards render. Also check an invalid city and an offline error.

**Decisions**
- Chart.js is loaded from a CDN, and no other front-end framework is used.
- Out of scope: user accounts, a database, and multi-city saved lists.
