from datetime import datetime, timezone
from pathlib import Path
from threading import Lock
import json
import math
import time
import httpx
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

# Locate the project folder
ROOT = Path(__file__).resolve().parent

# Read the sensor configuration
CONFIG = json.loads((ROOT / "config.json").read_text())

# RIVM API address
BASE = "https://api-samenmeten.rivm.nl/v1.0"

# Create the FastAPI application
app = FastAPI(title="Enschede temperature twin")

# Allow FastAPI to serve our HTML, CSS and JavaScript files
app.mount("/static", StaticFiles(directory=ROOT / "static"), name="static")

# Variables used to store previous results
cache = None
last_attempt = float("-inf")
last_error = None
lock = Lock()


# Function to request information from RIVM
def get_json(path, params=None):
    with httpx.Client(timeout=15, follow_redirects=True) as client:
        response = client.get(BASE + path, params=params)
        response.raise_for_status()
        return response.json()
def read_source():
    thing_id = CONFIG["thing_id"]
    stream_id = CONFIG["datastream_id"]

    # Get measurement box information
    thing = get_json(
        f"/Things({thing_id})",
        {"$expand": "Locations"}
    )

    # Get temperature datastream information
    stream = get_json(
        f"/Datastreams({stream_id})",
        {"$expand": "Thing,Sensor,ObservedProperty"}
    )

    # Check that the datastream belongs to the correct box
    if stream["Thing"]["@iot.id"] != thing_id:
        raise ValueError("This datastream belongs to a different Thing")

    # Check that the datastream measures temperature
    if stream["ObservedProperty"]["name"] != "temp":
        raise ValueError("Choose a temperature datastream")

    # Check the measurement unit
    unit = stream["unitOfMeasurement"].get("symbol", "")

    if unit not in ("C", "°C", "degC"):
        raise ValueError("The source must report degrees Celsius")

    # Get the sensor location
    point = thing["Locations"][0]["location"]

    if point["type"] != "Point":
        raise ValueError("Choose a point location")

    longitude, latitude = point["coordinates"][:2]

    if not (-180 <= longitude <= 180 and -90 <= latitude <= 90):
        raise ValueError("Invalid coordinates")

    # Request the latest 24 observations
    raw = get_json(
        f"/Datastreams({stream_id})/Observations",
        {
            "$top": 24,
            "$orderby": "phenomenonTime desc"
        }
    )

    history = []
    seen = set()

    # Process each observation
    for row in raw["value"]:
        value = row.get("result")

        # Skip invalid measurements
        if type(value) not in (int, float) or not math.isfinite(value):
            continue

        stamp = row["phenomenonTime"]

        # Use the end time if an observation contains a time interval
        end = stamp.split("/")[-1]
        parsed = datetime.fromisoformat(end.replace("Z", "+00:00"))

        if parsed.tzinfo is None:
            raise ValueError("Observation time has no timezone")

        # Avoid duplicate observations
        if stamp not in seen:
            history.append({
                "observed_at": stamp,
                "time_end": parsed.isoformat(),
                "temperature_c": value
            })
            seen.add(stamp)

    if not history:
        raise ValueError("No numeric observations available")

    # Arrange observations from oldest to newest
    history.sort(key=lambda item: item["time_end"])

    # Return the information needed by our digital twin
    return {
        "twin_id": "enschede-measurement-site",
        "source_name": thing["name"],
        "sensor_model": stream["Sensor"]["name"],
        "thing_id": thing_id,
        "datastream_id": stream_id,
        "longitude": longitude,
        "latitude": latitude,
        "source_url": f"{BASE}/Datastreams({stream_id})/Observations",
        "history": history,
        "latest": history[-1],
        "fetched_at": datetime.now(timezone.utc).isoformat()
    }
@app.get("/api/twin")
def twin():
    global cache, last_attempt, last_error

    with lock:
        # Check whether another RIVM request is due
        due = time.monotonic() - last_attempt >= CONFIG["upstream_seconds"]

        if due:
            last_attempt = time.monotonic()

            try:
                cache = read_source()
                last_error = None

            except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError):
                last_error = "Source unavailable or incompatible data"

        # Return an error if no sensor data is available
        if cache is None:
            raise HTTPException(
                status_code=502,
                detail="No source data yet. Check the API and config; retry after the cache interval or restart the server."
            )

        result = dict(cache)
        source_error = last_error

    # Calculate how old the latest observation is
    observed = datetime.fromisoformat(result["latest"]["time_end"])
    age = (datetime.now(timezone.utc) - observed).total_seconds() / 3600

    result["observation_age_hours"] = round(age, 2)

    # Identify recent or old observations
    result["data_status"] = (
        "Future timestamp" if age < -0.1
        else "Old observation" if age > CONFIG["stale_hours"]
        else "Recent observation"
    )

    # Report the connection status
    result["source_status"] = (
        source_error or "Last source request succeeded"
    )

    # Apply our teaching temperature threshold
    result["condition"] = (
        "Above teaching threshold"
        if result["latest"]["temperature_c"] > CONFIG["warm_threshold_c"]
        else "At or below teaching threshold"
    )

    result["threshold_c"] = CONFIG["warm_threshold_c"]
    result["upstream_seconds"] = CONFIG["upstream_seconds"]

    return result


# Serve the main HTML page
@app.get("/")
def home():
    return FileResponse(ROOT / "static" / "index.html")
