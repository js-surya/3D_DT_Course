# Midterm Plan: 3D Medical Drone Corridor Digital Twin (Enschede)

## 1. Case Study and Area of Interest

The case study area is an urban-to-peri-urban corridor in Enschede, the Netherlands, connecting **University of Twente (UT) / Kennispark** in the northwest to **Medisch Spectrum Twente (MST) Hospital** in the city center. The Area of Interest (AOI) covers a bounding box of roughly 5.0 km by 3.0 km (approximately 15 km2), spanning Kennispark, the Twekkelerveld residential district, the railway and Twentekanaal edge, and the dense inner city around Stationsplein and MST.

This corridor was selected for three practical reasons:

1. **Morphological and risk contrast:** Within a compact footprint, the route crosses open campus grounds, parks, water bodies, mid-rise residential blocks with schools, and dense inner-city buildings such as Alphatoren and the MST hospital complex. This creates meaningful trade-offs between shortest distance and ground-risk avoidance.
2. **Real operational context:** Enschede has active aviation and medical infrastructure, specifically MST's trauma helicopter pad and nearby Twente Airport (EHTW), alongside recent municipal and hospital trials on urban drone detection.
3. **Feasibility within nine weeks:** A 15 km2 AOI is small enough that 3D building datasets, 0.5 m elevation rasters, and a 3D routing grid can be processed, stored, and queried interactively on standard hardware without needing cloud compute clusters.

---

## 2. User and Problem

**Primary user:** A **Medical Drone Operations and Municipal Airspace Planner** (supporting a medical logistics operator or municipal safety coordinator preparing a Beyond Visual Line of Sight (BVLOS) corridor under the European Union Aviation Safety Agency (EASA) Specific Category).

In the Netherlands, point-to-point medical drone transport (such as urgent blood samples or diagnostics between hospitals, as demonstrated by ANWB Medical Drones) requires an Operational Authorization from the *Inspectie Leefomgeving en Transport* (ILT) based on a Specific Operations Risk Assessment (SORA) and coordination with air traffic control (LVNL). Moving beyond passive 3D visualization toward operational simulation (Biljecki et al., 2015), planning such a corridor cannot rely on 2D maps: building heights, roof shapes, and tree canopies form vertical obstacles, ground risk varies sharply between schoolyards and canals, and wind shifts with altitude (10 m vs. 80 m vs. 120 m) while creating turbulence behind tall structures.

**Core question the digital twin supports:**

> *Given current multi-altitude wind, gusts, precipitation, and active airspace constraints, what is the lowest-risk, obstacle-free 3D flight corridor between UT/Kennispark and MST Hospital, and does it offer a safe time advantage over ground ambulance transport?*

---

## 3. Requirements and Functionalities

Following the backward-chaining methodology of Cárdenas-León et al. (2026a), system requirements are derived directly from the user's decision rather than starting from available software features. First, the user's question is decomposed into physical and operational indicators; next, each indicator maps to concrete twin functionalities with explicit development priorities (**P1** = core must-have, **P2** = important dynamic/interactive feature, **P3** = stretch goal).

| Decision Sub-Question | Required Indicator | Concrete Functionality | Priority |
| :--- | :--- | :--- | :--- |
| Flyable 3D airspace | Building + canopy height + 15 m buffer | Mask 3DBAG and AHN CHM obstacles in 3D grid | P1 |
| Ground risk exposure | SORA ground-risk proxy per 25 m cell | Weight BAG functions (schools, homes) and BGT land use | P1 |
| Airspace restrictions | Official UAS geozones (MST, EHTW, Seveso sites) | Apply zone conditions per operation category | P1 |
| Flight weather gate | Multi-altitude wind, gusts (12.5/15 m/s limit), rain | Poll Open-Meteo API; trigger Go / Hold and energy cost | P1 |
| Optimal 3D route | 3D waypoints, length, duration, risk breakdown | Run 3D A* over 40-120 m layers with risk/speed slider | P1 |
| Local turbulence | Leeward wakes behind buildings > 20 m | Rotate 3D wake penalty boxes with live wind direction | P2 |
| Road comparison | Ground ambulance travel time | Compute OSM shortest path and time saved | P2 |
| Scenario stress-tests | Updated corridor under simulated hazards | Toggle MST helicopter, gust override, event closure | P2 |
| Interoperability | Standardized geospatial collections | Expose risk grid, obstacles, wakes via `pygeoapi` | P1 |
| Visual inspection | 3D trajectory animation and camera modes | Play CZML drone flight in CesiumJS (Overview / Chase) | P2 |
| Natural-language query | Filtered OGC/REST API results | Optional text-to-filter query bar | P3 |

---

## 4. Architecture Design

Figure 1 shows the four-tier architecture connecting consumed data sources, PostGIS/Python processing, provided web services, and client interfaces.

![System Architecture](figures/architecture.png)
*Figure 1: Four-tier system architecture showing consumed open data and live weather APIs, PostGIS/Python processing, provided OGC and REST services, and the CesiumJS user interface.*

### Consumed Services and Sources
- **3DBAG (TU Delft):** Tile downloads (GeoPackage/CityJSON) for backend processing and hosted Cesium 3D Tiles (`tileset.json`) for browser streaming.
- **PDOK AHN WCS & OGC APIs (BAG, BGT):** Queried via Python (`OWSLib` / HTTP) for 0.5 m DTM/DSM elevation rasters and land-use/building-function polygons.
- **OpenStreetMap Overpass API:** Consumed via `osmnx` for the road-ambulance ETA baseline.
- **Open-Meteo REST API:** Queried at runtime (`forecast` endpoint) for hourly wind at 10 m, 80 m, and 120 m, gusts, and precipitation.
- **UAS geozones file (Ministry of IenW):** Official Dutch drone zones (ED-318 format) around the MST trauma helicopter landing site, Twente Airport and Seveso sites, with height limits and conditions.

### Storage and Processing
Offline preprocessing runs in Python (`geopandas`, `rasterio`, `cjio`, `osmnx`) using a schema-aware ingestion pipeline (Cárdenas-León et al., 2026b). Clipped AOI layers (buildings, canopy obstacles, the 25 m SORA ground-risk grid, the multi-layer 3D voxel graph at `40, 60, 80, 100, 120 m` AGL, and geozones) are stored in **PostgreSQL/PostGIS**. At runtime, a Python routing engine merges PostGIS graph weights with live Open-Meteo data and UI toggles to run 3D A* pathfinding.

### Provided Services and Standards
To keep the twin interoperable rather than isolated in a local script, it provides three standard-based interfaces:
1. **`pygeoapi` (OGC API - Features):** Serves GeoJSON collections (`/collections/ground_risk_grid`, `/collections/tall_obstacles`, `/collections/wind_wakes`, `/collections/airspace_geozones`, `/collections/corridor_history`) for external GIS clients (QGIS) or AI agents.
2. **`FastAPI` REST Service:** Exposes `/api/weather/live`, `/api/corridor-3d`, and `/api/simulate-scenario`, returning 3D GeoJSON / CZML trajectories with safety and ETA metrics.
3. **Cesium 3D Tiles:** Streams LoD2.2 buildings from 3DBAG's 3D Tiles endpoint (with a local fallback subset).

### Architecture Justification Against Alternatives
- **`pygeoapi` + `FastAPI` vs. `GeoServer`:** GeoServer (WMS/WFS) works well for static vector/raster publishing, but computing dynamic 3D A* trajectories and wind-rotated wake polygons requires custom Java extensions or WPS, and WFS relies on verbose XML/GML. Using `pygeoapi` (JSON-native OGC API - Features) alongside `FastAPI` keeps the entire service stack in Python with native OpenAPI documentation.
- **`CesiumJS` vs. `Unity`:** Unity offers rich game physics, but introduces a separate C# codebase, heavy binary assets unsuitable for clean GitHub history, and extra `EPSG:28992` coordinate alignment work. CesiumJS natively streams 3D Tiles, animates CZML drone flights, and consumes GeoJSON/OGC APIs directly in any browser. It also deploys directly as a static frontend on **Vercel** (HTTPS), while the `FastAPI` and `pygeoapi` Python services run in a CORS-enabled container host (e.g., Render or Fly.io, with local Docker fallback during development).

---

## 5. Data Inventory and Intellectual Property

All primary datasets for the Enschede corridor are open and permit public distribution or reproducible retrieval, provided large raw binaries are kept out of git history. PDOK retired its "Drone no-fly zones" service on 30 June 2026, so airspace zones come from the official IenW geozones file. These zones are conditional: MST and Twente Airport exclude only the open category, while Seveso sites need an extra privilege on the operational authorisation.

| Dataset | Source | Format / Access | License | GitHub Sharing Status |
| :--- | :--- | :--- | :--- | :--- |
| 3D Buildings (LoD1.2 / LoD2.2) | 3DBAG (TU Delft) | GeoPackage / CityJSON / 3D Tiles | CC-BY 4.0 | Open; raw tiles excluded via `.gitignore`, fetched by script |
| Elevation (DTM & DSM, 0.5 m) | AHN (PDOK) | GeoTIFF via PDOK WCS | CC0 | Open; raw GeoTIFFs excluded, clipped via WCS script |
| Building Functions & Land Use | PDOK BAG & BGT | GeoJSON via OGC API / WFS | CC0 | Open; lightweight AOI extracts stored in `final/data/` |
| Road Network & POIs | OpenStreetMap | Overpass (`osmnx`) | ODbL | Open with attribution; clipped graph in `final/data/` |
| Live Wind, Gusts & Rain | Open-Meteo API | JSON REST API | CC-BY 4.0 | Live feed; sample cached responses allowed |
| UAS Geozones | Ministry of IenW (ED-318 file v3.7) | JSON (ED-318), clipped to GeoJSON | CC0 | Open; AOI extract and clipping script in `final/` |

All raw downloads (`*.gpkg`, `*.tif`, `*.laz`) and local environment files are ignored in `.gitignore`, and `final/data/README.md` will document exact retrieval steps so the dataset remains fully reproducible.

---

## 6. 3D Representation and Level of Detail

Selecting the appropriate Level of Detail (LoD) follows Biljecki et al. (2016): higher geometric detail is only justified where it alters the user's decision. For medical drone corridor planning, the twin uses **3DBAG LoD2.2** for buildings combined with a **2.5D/3D Canopy Height Model (CHM)** derived from AHN (`DSM - DTM` outside building footprints).

- **Why LoD2.2 over LoD1.2:** LoD1.2 represents each building as a single flat-topped extruded prism, either averaging roof height or clamping to eaves/ridge. In Enschede's center and around MST, pitched roofs, stepped upper floors, and rooftop structures can shift vertical clearance by 3 to 8 meters. LoD2.2 preserves roof ridges and superstructures accurately enough to determine valid obstacle buffers and identify tall structures (> 20 m) that generate leeward wake turbulence.
- **Why not LoD3 or indoor LoD4 (BIM/IFC):** Window frames, facade textures, and interior room layouts (LoD3/LoD4) have no bearing on outdoor BVLOS flight corridors at 40–120 m AGL, and would dramatically increase memory load, browser rendering latency, and data-licensing friction without improving corridor safety.
- **Why 3D trees matter:** Urban trees in parks and along Hengelosestraat reach 15–25 m and are absent from building registries. Subtracting AHN DTM from DSM outside BAG footprints provides a realistic 3D tree-obstacle volume for low-altitude approach and departure segments near UT and MST.

---

## 7. Methodology

Figure 2 illustrates the two-stage workflow separating offline spatial preparation from runtime dynamic routing.

![Methodology Flowchart](figures/methodology.png)
*Figure 2: Methodology flowchart separating offline PostGIS/Python preparation from runtime weather-aware 3D A* routing and OGC publication.*

In the **offline stage**, datasets are clipped to the UT-MST bounding box in `EPSG:28992`. Building heights (3DBAG LoD2.2) and tree heights (AHN `DSM - DTM`) form the obstacle surface, while BAG building functions and BGT land cover produce a 25 m SORA Ground-Risk Cost grid. Together these build a discrete **3D voxel graph** across five altitude layers (`40, 60, 80, 100, 120 m` AGL), blocking cells inside obstacles or static airspace buffers plus a 15 m clearance margin.

In the **runtime stage**, FastAPI pulls live wind vectors (`10, 80, 120 m`), gusts, and precipitation from Open-Meteo. A **Go / Weather-Hold gate** checks gusts against the selected drone limit (12.5 m/s Avy Aera or 15.0 m/s RigiTech Eiger); if exceeded, it triggers a Weather Hold and outputs the OSM ambulance route. Otherwise, tall buildings (> 20 m) project leeward wake boxes along the live wind direction. This is a fast geometric proxy chosen over full 3D CFD, which cannot recompute interactively per web request. Active UI hazards are applied, and **3D A\*** minimizes weighted ground risk, headwind penalty, and distance, streaming the result via `FastAPI` and `pygeoapi` to `CesiumJS`.

---

## 8. User Interface Mock-up

Figure 3 shows the planned CesiumJS browser interface, designed as an interactive mission-control simulation view aligned with the architecture in Figure 1.

![UI Mockup](figures/ui_mockup.png)
*Figure 3: Wireframe mockup of the CesiumJS web application, showing live weather status, scenario controls, 3D trajectory viewport, and telemetry comparison panel.*

The layout divides into four functional zones:
1. **Top Status Banner:** Displays the live Go / Weather-Hold gate (`FLIGHT CLEARED` or `WEATHER HOLD`), current Open-Meteo telemetry across altitudes, and a switch between live weather and manual simulation override.
2. **Left Mission and Scenario Panel:** Lets the user select Origin/Destination hubs, switch aircraft wind limits, adjust the **Shortest Time vs. Lowest SORA Risk** weighting slider, choose the operation category (specific or open), toggle dynamic hazards (*Simulate 14.0 m/s Gust*, *Temporary Event No-Fly Zone*), and toggle 3D map layers.
3. **Center CesiumJS 3D Viewport:** Streams 3DBAG LoD2.2 buildings over the color-coded SORA ground-risk grid, renders the official geozones as cylinders (red if closed, amber if conditional) and orange leeward wake zones, and animates a 3D drone along the computed trajectory alongside a dashed OSM road-ambulance baseline. A bottom playback bar switches between **Overview** and **Chase Cam** views.
4. **Right Safety and Telemetry Panel:** Summarizes drone flight duration versus road ambulance ETA, route length, cruise altitude, minimum obstacle clearance, percentage of high-risk overflight, vertical wind profile (`40/80/120 m`), and direct links to the `pygeoapi` OGC API collections and GeoJSON export.

---

## 9. Work Plan, Risks, and Fallbacks

Table 3 outlines the weekly schedule from midterm submission through the 22 January presentation and 29 January final repository deadline.

| Week | Dates | Planned Tasks | Deliverable |
| :--- | :--- | :--- | :--- |
| W1-W2 | 6-16 Dec | Finalize midterm plan, diagrams, and exercises; set up repo | Midterm (16 Dec) |
| W3 | 17-23 Dec | Build Python ETL to clip 3DBAG, AHN WCS, BAG/BGT, OSM into PostGIS | PostGIS AOI DB |
| W4 | 24-30 Dec | Derive AHN CHM, 25 m SORA risk grid, and 3D voxel graph (40-120 m) | 3D risk & voxel grid |
| W5 | 31 Dec-6 Jan | Implement Open-Meteo client, wake model, OSM baseline, 3D A* in FastAPI | Working `/corridor-3d` |
| W6 | 7-13 Jan | Configure `pygeoapi` and `FastAPI` container deployment; deploy CesiumJS viewer and HUD to Vercel | Live prototype on Vercel |
| W7 | 14-21 Jan | Test edge cases, record demo video, prepare slides, rehearse talk | Presentation (22 Jan) |
| W8 | 22-29 Jan | Complete `final/ANSWERS.md`, screenshots, AI reflection, and release tag | Final repo (29 Jan) |

### Key Risks and Fallbacks
- **Risk 1: 3D A* computation too slow for interactive UI updates.** *Mitigation / Fallback:* Coarsen horizontal voxel grid from 25 m to 50 m (cutting nodes by 75%) and keep pathfinding inside NumPy/SciPy sparse adjacency matrices; pre-cache baseline corridors if needed.
- **Risk 2: AHN DSM minus DTM produces noisy artifacts (e.g., cranes, trucks, or misaligned building edges).** *Mitigation / Fallback:* Apply morphological smoothing and a minimum cluster area filter (> 9 m2) after masking BAG footprints buffered by 1.5 m.
- **Risk 3: External 3DBAG 3D Tiles or Open-Meteo API unreachable during live demo.** *Mitigation / Fallback:* Bundle a clipped local GeoJSON/glTF building subset and cached historical Open-Meteo weather profiles in `final/data/` with an offline toggle in the UI.
- **Risk 4: `pygeoapi` + PostGIS configuration delays.** *Mitigation / Fallback:* Serve exported GeoPackage/GeoJSON files directly through `pygeoapi`'s built-in file provider inside Docker, which still provides a fully compliant OGC API - Features service with minimal setup overhead.

---

## References

- Biljecki, F., Stoter, J., Ledoux, H., Zlatanova, S., & Çöltekin, A. (2015). Applications of 3D city models: State of the art review. *ISPRS International Journal of Geo-Information*, 4(4), 2842–2889.
- Biljecki, F., Ledoux, H., & Stoter, J. (2016). An improved LOD specification for 3D building models. *Computers, Environment and Urban Systems*, 59, 25–37.
- Cárdenas-León, I., Nourian, P., Koeva, M., & Pfeffer, K. (2026a). Where to start with urban digital twins? Backward-chaining key indicators for cross-sector water, heat, and housing impact analysis. *Computers, Environment and Urban Systems*, 131, 102512. https://doi.org/10.1016/j.compenvurbsys.2026.102512
- Cárdenas-León, I., Koeva, M., Nourian, P., & Pfeffer, K. (2026b). From planning question to spatial database: A geospatial data scheme-aware importer for urban digital twins. *ISPRS Annals of the Photogrammetry, Remote Sensing and Spatial Information Sciences*, XII-4/W2-2026, 33–40. https://doi.org/10.5194/isprs-annals-XII-4-W2-2026-33-2026
- Ministerie van Infrastructuur en Waterstaat. (2026). *ED318zoneringsbestand v3.7* (UAS geographical zones, valid from 26 November 2026) [Data set]. https://www.luchtvaartindetoekomst.nl/onderwerpen/o/onbemande-luchtvaart
