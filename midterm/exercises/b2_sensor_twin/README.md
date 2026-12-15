# B2 Sensor data integration: Enschede temperature twin

Exercise 09 "Build a geographic digital twin from sensor data". A FastAPI backend reads the public RIVM Samen Meten API (OGC SensorThings) for measurement box SMC_19460 (Thing 12324, temperature datastream 55965) and serves a simpler JSON at `/api/twin`. A plain HTML/CSS/JavaScript page shows the latest temperature, the sensor on a Leaflet map and the last 24 observations.

## My extension

On top of the workshop code I added three of the optional ideas in `static/app.js`, `static/index.html` and `static/style.css`:

- a line chart of the recent observations (Chart.js). The x axis uses the real observation times, and the line is broken where the sensor sent nothing for more than 2 hours, so missing data is not drawn as a trend;
- minimum, maximum and average of the recent observations;
- a data age line ("Recorded 2.3 days ago") with a warning when the observation is old.

## How to run

```bash
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m uvicorn main:app --reload
```

Then open http://127.0.0.1:8000/ (the twin) and http://127.0.0.1:8000/docs (the API documentation).

`config.json` selects the sensor. For the second sensor of the exercise (OHN_tw-5004, near the UT campus) use `"thing_id": 12337` and `"datastream_id": 56014`. Restart the server after changing `config.json`, because it is only read at startup.

## Data

RIVM Samen Meten (https://api-samenmeten.rivm.nl/v1.0), public, no API key. Map: © OpenStreetMap contributors (ODbL).

## Credits

Based on the workshop and starter code by Joan Njoroge (twinlink.eu / University of Twente).
