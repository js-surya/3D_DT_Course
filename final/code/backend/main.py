"""FastAPI backend starter for the Enschede 3D Medical Drone Corridor Digital Twin."""

import json
import os
import sys
import urllib.request
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

CODE_DIR = Path(__file__).resolve().parents[1]
if str(CODE_DIR) not in sys.path:
    sys.path.insert(0, str(CODE_DIR))

from config import AOI_WGS84, DRONE_PROFILES, ENDPOINTS, HUBS  # noqa: E402

DATA_DIR = CODE_DIR.parent / "data"

app = FastAPI(
    title="Enschede 3D Medical Drone Corridor API",
    version="0.1.0",
)

allowed_origins = os.getenv("ALLOWED_ORIGINS", "*").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/api/config")
def get_config():
    return {
        "aoi": AOI_WGS84,
        "hubs": HUBS,
        "drone_profiles": DRONE_PROFILES,
    }


@app.get("/api/weather/live")
def get_live_weather():
    """Fetch live Open-Meteo wind/gust telemetry with local sample fallback."""
    try:
        req = urllib.request.Request(
            ENDPOINTS["open_meteo"],
            headers={"User-Agent": "Enschede-3D-Drone-Twin/0.1"},
        )
        with urllib.request.urlopen(req, timeout=10) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        payload["source"] = "open-meteo-live"
        return payload
    except Exception:
        sample_path = DATA_DIR / "sample_weather.json"
        if sample_path.exists():
            payload = json.loads(sample_path.read_text(encoding="utf-8"))
            payload["source"] = "local-cached-fallback"
            return payload
        return {"error": "Weather feed unavailable and no local cache found"}
