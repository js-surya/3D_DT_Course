# Data Sources and Access

Raw geospatial datasets (such as large AHN GeoTIFFs, 3DBAG GeoPackages, and BGT extracts) are excluded from git tracking via `.gitignore`. Processing scripts in `final/code/` will fetch and clip these open datasets reproducibly for the Enschede corridor AOI.

## Datasets Used

1. **3DBAG** (TU Delft / 3D Geoinformation) - LoD1.2 / LoD2.2 buildings (CC-BY 4.0)
2. **AHN** (PDOK / Waterschapshuis) - 0.5m DTM and DSM via PDOK WCS (CC0)
3. **PDOK BAG & BGT** - Building functions, water, roads, and green areas (CC0)
4. **OpenStreetMap** - Road network for ambulance fallback baseline (ODbL)
5. **Open-Meteo API** - Live hourly wind speed/direction/gusts at 10m, 80m, 120m and precipitation (CC-BY 4.0)
6. **UAS geozones** - The current prototype still uses zones around the MST helipad and Twente Airport that were digitized from GoDrone (LVNL). They will be replaced by the official IenW file (ED-318 v3.7) named in the midterm plan.
