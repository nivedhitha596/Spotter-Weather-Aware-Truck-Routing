# Spotter — Weather-Aware Truck Routing

Spotter is a full-stack Weather-Aware Truck Routing platform designed for freight dispatchers and commercial truck drivers to evaluate alternative corridors against live weather hazards, cargo load weights, and travel times.

---

## Architecture & Tech Stack

### Frontend (`frontend/`)
- **React 18** + **TypeScript** + **Vite**
- **Tailwind CSS v4**
- **React Router** (`Dashboard`, `Route Planner`, `Weather Analysis`, `Route History`, `Settings`)
- **Mapbox GL JS** (interactive multi-route display, checkpoint markers, and 0–48h corridor weather heatmap)
- **Recharts** (corridor wind, rainfall, snowfall, and risk score charts)
- **Lucide React** icons

### Backend (`backend/`)
- **Python 3.11+** + **Django 5** + **Django REST Framework**
- **Reusable Risk Engine** (`backend/risk_engine/engine.py`)
- **Mapbox Directions & Geocoding Integration** (`backend/routing/services.py`)
- **Open-Meteo Hourly Forecast Integration** (`backend/weather/services.py`)
- **Route Recommendation Engine** (`backend/routing/recommendation.py`)

---

## Weather Risk Rules (`backend/risk_engine/engine.py`)

| Risk Level | Wind (mph) | Rain (in/hr) | Snow (in/hr) |
| :--- | :--- | :--- | :--- |
| **Low** | `< 25` | `< 0.10` | `< 0.5` |
| **Moderate** | `25–34` | `0.10–0.25` | `0.5–1.0` |
| **High** | `35–44` | `0.25–0.50` | `1.0–2.0` |
| **Severe** | `45–54` | `0.50–1.00` | `2.0–3.0` |
| **No Travel** | `>= 55` | `> 1.00` | `> 3.0` |

### Load-Weight Escalations
- **Wind >= 55 mph**: `No Travel` for any load
- **Wind 45–54 mph AND Load > 30,000 lb**: escalated to `No Travel`
- **Wind 35–44 mph AND Load > 40,000 lb**: escalated to `Severe`

### Route Recommendation Priority
1. Fewest **Severe** miles (and zero **No Travel** miles)
2. Fewest **High** miles
3. Lowest **average risk** score
4. Shortest **travel time**

---

## API Endpoints

- `GET /api/health/` — Service health and Mapbox configuration check
- `GET /api/routes/geocode/?q=<query>` — Location search via Mapbox Geocoding API
- `POST /api/routes/plan/` — Generates up to 3 alternative routes, samples 10/25/50-mile checkpoints, fetches Open-Meteo forecasts, evaluates risk, and returns ranked routes + recommendation
- `GET /api/weather/checkpoints/` — Evaluates weather forecasts and risk at requested checkpoint coordinates
- `POST /api/routes/recommend/` — Ranks candidate routes using the backend recommendation engine
- `GET /api/routes/history/` & `DELETE /api/routes/history/<id>/` — Persisted route history

---

## Setup & Running Locally

### 1. Environment Variables
Copy the example environment files and populate your Mapbox token(s):

```bash
# Backend
cp backend/.env.example backend/.env

# Frontend
cp frontend/.env.example frontend/.env
```

Required keys:
- `MAPBOX_ACCESS_TOKEN` in `backend/.env` (used server-side for Mapbox Directions & Geocoding)
- `VITE_MAPBOX_ACCESS_TOKEN` in `frontend/.env` (Mapbox public `pk.*` token for Mapbox GL JS map rendering)
- **Open-Meteo** requires no API key.

### 2. Backend Setup (Django)

```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python manage.py makemigrations
python manage.py migrate
python manage.py test
python manage.py runserver 8000
```

### 3. Frontend Setup (React + Vite)

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.
