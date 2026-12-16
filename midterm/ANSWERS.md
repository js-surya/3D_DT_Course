# Midterm Assignment – Answer Sheet

**Student name:** Surya Jamuna Rani Subramaniyan (S3664414)
**Date:** 16 December 2026

## Preparation: existing Digital Twins

### Example 1: Helsinki Energy and Climate Atlas

**Link for access:** https://kartta.hel.fi/3d/atlas/

| Question | Answer |
| --- | --- |
| What is the goal of the Digital Twin? | Support energy saving and renewable energy in the building stock of Helsinki (City of Helsinki, 2020). |
| What questions can it answer? | How much sun does this building get per month? What is its expected heating demand until 2050? |
| What is positive? | It answers a concrete question per building, and part of the input data is open. |
| What would you have done differently? | Open with one energy layer switched on. Now it starts with plain white buildings, and the solar calculation is on a separate page. |
| Who are the target audience and stakeholders? | Property owners, city planners and energy saving companies. |
| How are outcomes measured? | Energy indicators per building, such as heat and electricity use and solar radiation. |

### Example 2: 3D Amsterdam (Netherlands3D)

**Link for access:** https://3d.amsterdam.nl

| Question | Answer |
| --- | --- |
| What is the goal of the Digital Twin? | Share urban planning data with citizens and show new developments in 3D (Twin4Resilience, n.d.). |
| What questions can it answer? | Are solar panels visible on a historic building? Where does the shadow of a new building fall at a given time? |
| What is positive? | Open source and reusable, also by other cities. Users can add their own data layers (Netherlands3D, n.d.). |
| What would you have done differently? | Start from one user question. A general viewer leaves the analysis to the user. |
| Who are the target audience and stakeholders? | Urban planners, citizens, developers and architects. |
| How are outcomes measured? | I found no public indicators. The Twin4Resilience pilot plans to test its usability in the different phases of urban planning. |

## 1. Decision Making

### 1.1 Your study case

**Study case:** 3D medical drone corridor between the University of Twente (UT) / Kennispark and the Medisch Spectrum Twente (MST) hospital in Enschede.

The area is about 5 by 3 km. I chose it because the route crosses open campus, water, the Twekkelerveld neighbourhood with schools, and the dense city centre, so the shortest route is not always the safest. MST has a trauma helicopter landing site and Twente Airport (EHTW) is close, so there are real airspace rules. It is also small enough to process on a laptop in nine weeks.

**What is your Digital Twin goal?**

Help a drone operations planner to find and explain a safe 3D route between UT and MST under the current weather and airspace rules. The flight is Beyond Visual Line of Sight (BVLOS) in the EASA Specific Category, so the operator needs an authorisation from the *Inspectie Leefomgeving en Transport* (ILT), based on a Specific Operations Risk Assessment (SORA). 3D city models are used for many urban questions (Biljecki et al., 2015). Here a 2D map is not enough, because roofs and trees are obstacles and wind changes with height.

**What questions can your Digital Twin answer?**

- Main question: what is the obstacle-free 3D route with the lowest risk between UT and MST for the current wind, gusts, rain and airspace zones, and is it faster than an ambulance by road?
- Can the drone fly now, or is there a weather hold?
- Which official drone zones does the route enter, and under which condition?
- How does the route change with strong gusts or a closed event area?

**Who are your target audience and stakeholders?**

| Stakeholder | Who are they? | What would make them happy? | What do they demand from a Digital Twin? | Geoinformation literacy (low / medium / high) | Domain knowledge of the theme (low / medium / high) |
| --- | --- | --- | --- | --- | --- |
| Drone operations planner (main user) | Prepares BVLOS flights for a medical drone operator | A safe route they can defend | Route, height, clearance and weather limits | Medium: works with maps | High: plans flights |
| MST hospital | Sends and receives samples | Fast and reliable delivery | Delivery time compared with the road | Low: not a GIS user | Medium: knows the logistics |
| ILT | Gives the authorisation | Clear evidence of the risk | Ground risk and zones, with sources | Medium: reads risk maps | High: aviation rules |
| Municipality of Enschede | Responsible for public safety | Few flights over busy places | Scenarios with events and closed areas | High: has GIS staff | Medium: safety, not aviation |
| Residents | Live under the route | Less risk and nuisance | A simple view of where it flies | Low: general public | Low: no aviation background |

**Summary of the user requirements: what are the expected outcomes and measurements?**

I worked backwards from the planner's decision to indicators and functions (Cárdenas-León et al., 2026a). P1 is a must, P2 is important, P3 is extra.

| User need | Indicator | Functionality | Priority |
| --- | --- | --- | --- |
| No collision | Clearance to buildings and trees | Block obstacles in a 3D grid | P1 |
| Low risk on the ground | Ground risk per 25 m cell | Weight homes, schools and land use | P1 |
| Follow the airspace rules | Official UAS geozones | Apply the condition per operation category | P1 |
| Fly only in safe weather | Wind, gusts and rain | Go or Weather Hold with live forecast | P1 |
| Best route | Length, time and risk | 3D A* with a time or risk slider | P1 |
| Use in other systems | Standard services | OGC API with `pygeoapi` | P1 |
| Compare with the road | Ambulance travel time | Shortest path on OSM roads | P2 |
| Test what-if cases | New route per scenario | Switches for gusts and events | P2 |
| Avoid turbulence | Wake behind buildings > 20 m | Wake boxes that turn with the wind | P2 |
| Ask in plain language | Filtered results | Text to API query | P3 |

**How will you measure these outcomes?**

| Indicator name | Description | Unit of measurement | Frequency |
| --- | --- | --- | --- |
| Time saved | Road travel time minus drone flight time, UT to MST | minutes | Every route calculation |
| High-risk overflight | Part of the route above high ground risk cells | % of route length | Every route calculation |
| Minimum clearance | Smallest distance between route and buildings or trees | m | Every route calculation |
| Zone conflicts | Zones entered without meeting their condition, should be 0 | count | Every route calculation |
| Flyable hours | Hours where gusts stay under the drone limit | hours per day | Daily |

## 2. Collection and Interactions

### 2.1 Data needs

| Data needed | Purpose in the Digital Twin | Available? (yes / no / partly) | Open source or proprietary | Source and link | How you will collect or access it |
| --- | --- | --- | --- | --- | --- |
| 3D buildings (LoD2.2) | Obstacles and 3D view | Yes | Open, CC BY 4.0 | [3DBAG](https://3dbag.nl) | GeoPackage / CityJSON download, 3D Tiles |
| Elevation DTM and DSM, 0.5 m | Ground and tree heights | Yes | Open, CC0 | [AHN](https://www.ahn.nl) | GeoTIFF from PDOK WCS |
| Building functions and land use | Ground risk | Yes | Open, CC0 | [BAG and BGT, PDOK](https://www.pdok.nl) | GeoJSON from OGC API |
| Roads | Ambulance route | Yes | Open, ODbL | [OpenStreetMap](https://www.openstreetmap.org) | `osmnx` |
| Wind, gusts and rain | Weather gate and route cost | Yes, live forecast | Open, CC BY 4.0 | [Open-Meteo](https://open-meteo.com) | JSON REST API |
| UAS geozones | Airspace rules | Yes | Open, CC0 | [Ministry of IenW](https://www.luchtvaartindetoekomst.nl/onderwerpen/o/onbemande-luchtvaart) | ED-318 JSON file v3.7 |

All data may be shared with attribution. For OpenStreetMap (ODbL), a database made from its data must also keep the same licence. Large raw files stay out of GitHub with `.gitignore`; the repository has the small extracts and the steps to download the rest. PDOK stopped its drone zone service on 30 June 2026, so I use the official IenW file. MST and Twente Airport only exclude the open category, while Seveso sites need an extra privilege.

## 3. Process and Analysis

### 3.1 How can the data interact with each other?

All layers are clipped to the same area in RD New (EPSG:28992) and meet in one 3D grid. 3DBAG and AHN give the obstacle height per cell, BAG and BGT give the ground risk, and the geozones close cells or put a condition on them. The live wind changes the cost of flying through a cell. OSM stays separate and gives the road time to compare with.

### 3.2 How can you process the data?

**Offline:** Python scripts clip the data and store it in PostGIS, following the schema-aware import of Cárdenas-León et al. (2026b). Tree height is DSM minus DTM outside the buildings. The result is a 25 m ground risk grid and a 3D grid with flight layers at 40, 60, 80, 100 and 120 m. Cells inside obstacles plus 15 m clearance are blocked. The 15 m is my own starting value.

**At runtime:** FastAPI gets the weather from Open-Meteo. If gusts are above the limit of the selected drone (Avy Aera 30 knots or 15.4 m/s, RigiTech Eiger 15 m/s; Avy, n.d.; RigiTech, n.d.), the twin shows a Weather Hold and the road route. Otherwise 3D A* finds the route with the lowest mix of risk, headwind and distance. Wakes behind tall buildings are simple boxes, because a full CFD wind model is too slow for a web request.

### 3.3 Flowchart

![Flowchart of the Digital Twin](figures/methodology.png)

*Figure 1: Workflow with offline preparation and runtime routing.*

### 3.4 Methods and tools

| Step | Method | Tool | Why this choice? |
| --- | --- | --- | --- |
| Prepare data | Clip, join, DSM minus DTM | Python (`geopandas`, `rasterio`) | Can be repeated with one script |
| Store | Spatial database | PostGIS | Handles vector layers and queries |
| Find the route | 3D A* on a grid | Python, FastAPI | Can avoid obstacles at several heights |
| Share data | OGC API - Features | `pygeoapi` | Open standard, works in QGIS |
| Show in 3D | 3D Tiles and CZML | CesiumJS | Runs in a browser, streams 3DBAG |

## 4. Insights

### 4.1 UI mockup

![UI mockup of the Digital Twin](figures/ui_mockup.png)

*Figure 2: Mockup of the CesiumJS web viewer. All numbers are example values.*

### 4.2 User interaction and expected outcomes

**How does the user interact with the Digital Twin?**

The planner picks a start, a destination, a drone and the operation category on the left, and moves a slider between shortest time and lowest risk. Switches add gusts or an event zone. The route then updates in the 3D view in the middle, with geozones in red (closed) or amber (conditional). The top bar shows the weather and Go or Hold. The right panel shows time, length, clearance and risk next to the ambulance.

**What are the expected outcomes?**

A route with numbers the planner can use in the authorisation request, a clear reason when a flight is not possible, and a comparison with the road. Others can load the same layers through the API.

The twin supports planning and does not replace the ILT authorisation. The ground risk is a simple score, not a full SORA, the wakes are simplified boxes, and the weather is a forecast, not a measurement on the route.

## 5. Architecture

![System Architecture](figures/architecture.png)

*Figure 3: Architecture with data sources, storage, processing, services and user interface.*

- **Consumed services:** PDOK WCS and OGC APIs (AHN, BAG, BGT), 3DBAG 3D Tiles, OpenStreetMap Overpass and the Open-Meteo API.
- **Provided services:** OGC API - Features with `pygeoapi` (risk grid, obstacles, wakes, geozones, routes) and a REST API with FastAPI (`/api/weather/live`, `/api/corridor-3d`, `/api/simulate-scenario`) that returns GeoJSON or CZML.
- **Deployment:** the viewer runs on Vercel and the Python services in a container, with local Docker as backup.

**Why not GeoServer?** It is good for publishing fixed layers, but my route is calculated per request, which would need Java extensions. With `pygeoapi` and FastAPI everything stays in Python.

**Why not Unity?** It needs C#, large binary files and extra work for RD coordinates. CesiumJS reads 3D Tiles and GeoJSON directly in the browser.

## 6. 3D Representation

The twin uses 3DBAG **LoD2.2** plus tree heights from AHN. A higher LoD only helps if it changes the decision of the user (Biljecki et al., 2016).

- **LoD1.2** gives every building one flat roof, so the top of a pitched or stepped roof can be wrong. That matters for clearance.
- **LoD3 and indoor models** add windows and rooms, which do not matter at 40 to 120 m and make the viewer slow.
- **Trees** are not in the BAG, but they are obstacles near take-off and landing.

## 7. Work Plan, Risks and Fallbacks

| Week | Dates | Tasks | Deliverable |
| --- | --- | --- | --- |
| W1-W2 | 6-16 Dec | Plan, figures, exercises | Midterm (16 Dec) |
| W3 | 17-23 Dec | Clip all data into PostGIS | Database |
| W4 | 24-30 Dec | Tree heights, risk grid, 3D grid | Grids |
| W5 | 31 Dec-6 Jan | Weather, wakes, road time, 3D A* | Working route API |
| W6 | 7-13 Jan | `pygeoapi`, deploy services and viewer | Online prototype |
| W7 | 14-21 Jan | Test, video, slides | Presentation (22 Jan) |
| W8 | 22-29 Jan | Final answers and screenshots | Final (29 Jan) |

| Risk | Fallback |
| --- | --- |
| 3D A* is too slow | Use a 50 m grid and save standard routes |
| Tree heights have errors (cranes, building edges) | Filter small clusters and buffer the buildings |
| 3DBAG or Open-Meteo is offline in the demo | Local building subset and a saved forecast, marked as old |
| PostGIS setup takes too long | Serve GeoJSON or GeoPackage files with `pygeoapi` |

## References

- Avy. (n.d.). *Aera*. https://avy.eu/product/aera
- Biljecki, F., Stoter, J., Ledoux, H., Zlatanova, S., & Çöltekin, A. (2015). Applications of 3D city models: State of the art review. *ISPRS International Journal of Geo-Information*, 4(4), 2842–2889.
- Biljecki, F., Ledoux, H., & Stoter, J. (2016). An improved LOD specification for 3D building models. *Computers, Environment and Urban Systems*, 59, 25–37.
- Cárdenas-León, I., Nourian, P., Koeva, M., & Pfeffer, K. (2026a). Where to start with urban digital twins? Backward-chaining key indicators for cross-sector water, heat, and housing impact analysis. *Computers, Environment and Urban Systems*, 131, 102512. https://doi.org/10.1016/j.compenvurbsys.2026.102512
- Cárdenas-León, I., Koeva, M., Nourian, P., & Pfeffer, K. (2026b). From planning question to spatial database: A geospatial data scheme-aware importer for urban digital twins. *ISPRS Annals of the Photogrammetry, Remote Sensing and Spatial Information Sciences*, XII-4/W2-2026, 33–40. https://doi.org/10.5194/isprs-annals-XII-4-W2-2026-33-2026
- Ministerie van Infrastructuur en Waterstaat. (2026). *ED318zoneringsbestand v3.7* (UAS geographical zones, valid from 26 November 2026) [Data set]. https://www.luchtvaartindetoekomst.nl/onderwerpen/o/onbemande-luchtvaart
- City of Helsinki. (2020). *Helsingin Energia- ja ilmastoatlas* [Showcase]. Helsinki Region Infoshare. https://hri.fi/data/en/showcase/helsingin-energia-ja-ilmastoatlas
- Netherlands3D. (n.d.). *Wat is Netherlands3D?* https://netherlands3d.eu/docs/functionaliteiten/wat-is-netherlands3d/
- RigiTech. (n.d.). *Eiger*. https://rigi.tech/eiger
- Twin4Resilience. (n.d.). *City of Amsterdam*. Interreg North-West Europe. https://t4r.nweurope.eu/city-of-amsterdam
