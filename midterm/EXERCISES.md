# Exercises – Answer Sheet

### LIST OF EXERCISES

**Student name:** Surya Jamuna Rani Subramaniyan (S3664414)
**Date:** 16 December 2026

The exercises count for 5% of the final grade (results 2% + reflection 3%). Completing the other track as well gives a bonus of +2%.

## How to fill in this sheet

1. Choose **one** track and tick it below.
2. For each exercise in your track, give:
   - **Result:** one or two screenshots, an output file or a link that shows the exercise works.
   - **Reflection:** about half a page that answers the three questions.
3. Put your screenshots and output files in [`figures/track-a/`](figures/track-a/) or [`figures/track-b/`](figures/track-b/) and link or embed them with relative paths, e.g. `![Exercise 1](figures/track-a/ex1_result.png)`.
4. For the bonus, also fill in the section of the other track. Delete the section of a track you did not do.

## Chosen track

- [x] **Track A – no programming:** the 5 initial exercises
- [x] **Track B – advanced (programming needed):** cross-domain digital twin and sensor data integration
- [x] **Bonus:** I completed both tracks

---

## Track A – no programming

### Exercise A1: Visualizing existing data (AHN terrain and 3D BAG buildings)

**Result**

![Exercise A1 result: AHN terrain heightmap with the 3D BAG LoD2.2 buildings of the UT campus on top, Horst complex in front](figures/track-a/a1_result.png)

Heightmap (16 bit PNG, 4033 x 2017 px = 4033 x 2017 m, contrast stretched for this preview): [preview](figures/track-a/a1_heightmap_preview.png). Output files and scripts: [`exercises/track_a/a1/`](exercises/track_a/a1/) (`terrain_dtm_heightmap_16bit.png`, `campus_buildings_lod22.obj`, size and height range of the terrain in `terrain_dtm_heightmap_info.json`).

**Reflection**

- **What did you do?**
  I downloaded the AHN height data for the campus from the PDOK WCS and the two 3D BAG OBJ tiles from the guide. TerreSculptor only runs on Windows, so I did the same steps with a Python script: fill the no-data holes, cut out 4033 x 2017 m and save it as a 16 bit grayscale PNG. In Blender I imported both tiles, joined them, moved them to the origin, separated them into single buildings and exported one OBJ. To check it I put the heightmap under the buildings with a displace modifier and rendered it.
- **What did you struggle with, and how did you solve it?**
  My first heightmap was made from the DSM, but that includes trees and buildings, so the terrain became very spiky and the 3D BAG buildings disappeared inside it. I switched to the DTM (bare ground), which is what you want under separate building models. The height of the buildings was the other problem. I first moved them down by the lowest point of the terrain, but when I started the roads and my own building at z = 0 the buildings would have stood about 8 m too high. I took the ground height around the Horst and my plot from the DTM and used NAP 30 m as zero for all exercises. Also the PDOK WCS refused my first request because the image may be at most 4000 pixels wide, so I downloaded it in two halves.
- **How useful is it for your own digital twin? Will you use it in your final?**
  Useful, because AHN and 3D BAG are the base of my drone corridor twin anyway. I will not use the heightmap PNG, because CesiumJS can show 3D BAG and terrain directly. What I keep is the choice DTM vs DSM: for flying height and obstacles I need the DSM, for the ground under the models the DTM. And I will write down the origin and height offset, because mixing RD New, NAP and a local scene gives exactly the floating models I had here.

### Exercise A2: QGIS to Blender (building plot with water)

**Result**

![Exercise A2 result: building ring after Knife Project in Blender, top view on the PDOK aerial photo as reference image, water hidden](figures/track-a/a2_result.png)

The plot in QGIS (plot outline yellow, building ring orange, water blue): [screenshot](figures/track-a/a2_qgis_plot.png). The same Blender view with the water visible: [screenshot](figures/track-a/a2_blender_water.png). Shapefiles, Blender file and scripts: [`exercises/track_a/a2/`](exercises/track_a/a2/).

**Reflection**

- **What did you do?**
  I drew the plot for the new building on the grass field north of the Horst parking with the PDOK aerial photo as background. In QGIS I made the inward buffer for the courtyard water, the Difference for the building ring and a water connection to the pond south of the parking, and exported them as shapefiles. In Blender I imported them with BlenderGIS, filled the ring, used Knife Project with the water and added the aerial photo as reference image.
- **What did you struggle with, and how did you solve it?**
  My first plot reached far to the east and the courtyard became a thin strip, so I made it more compact and used a buffer of -15 m instead of -20 m to keep a bigger courtyard. Knife Project gave me the most trouble. At first it cut nothing, also in top view. It only worked with "Cut Through" on, probably because the water lies in the same plane as the building. Then only one of the two cuts appeared, because I had snapped the corner of the water exactly on the courtyard edge in QGIS. Moving the water 1 cm while cutting fixed it. So the snapping the guide recommends was what made the knife fail.
- **How useful is it for your own digital twin? Will you use it in your final?**
  The QGIS part is the most useful for me: buffers, differences and snapping are what I need for the areas around roads and buildings that count for the ground risk under the flight path in my drone corridor. In my final I work in CesiumJS with real coordinates, so I probably will not go through Blender there.

### Exercise A3: Creating a 3D building in Blender

**Result**

![Exercise A3 result: the new building in Blender, Material Preview, on the aerial photo](figures/track-a/a3_result.png)

Normals check with Face Orientation (front faces are see-through in Blender 5.3, wrong faces show red): [screenshot](figures/track-a/a3_normals_check.png). FBX export (X forward, Z up) and Blender file: [`exercises/track_a/a3/`](exercises/track_a/a3/).

**Reflection**

- **What did you do?**
  I continued with the ring from A2 and made a Carre-like building: 4 floors around the courtyard, the north wing 2 floors higher, and no ground floor where the water goes under the building. For the windows I split the walls into parts of about 3 m, made an inset and pushed the glass in. The roofs got a parapet and the west side a glass entrance. I used five materials and exported it as FBX. I wrote it as a script, because I changed the design a few times.
- **What did you struggle with, and how did you solve it?**
  The windows first came out broken, with grey slanted faces between the floors. The floors share their horizontal edges, so every edge was cut twice in different ways. Cutting each edge once fixed it. The bigger problem showed up in the Face Orientation check: parts of the building were red, also after Recalculate Outside. The script had left a hidden floor slab inside the building at every level, because the extrude in bmesh keeps the old faces. After deleting those the whole building was red, so all normals pointed inwards and I flipped them. Two roof faces were also not flat after lowering the roof, so I changed the script to set the roof height exactly. One narrow face at the west corner still shows red in the check.
- **How useful is it for your own digital twin? Will you use it in your final?**
  For my drone twin I do not design buildings, but I do need simple models of things that are not in 3D BAG, like a drone landing spot at the hospital. Extruding a footprint per floor is exactly what I would do for that. The normals check is also a lesson: flipped or double faces look fine in a render but cause trouble for line of sight or obstacle checks.

### Exercise A4: OSM to 3D model (road network)

**Result**

![Exercise A4 result: the 3D road network and parking areas of the UT campus in Blender](figures/track-a/a4_result.png)

All parts together as a check before Twinmotion (AHN terrain, 3D BAG buildings, OSM roads and my new building in orange): [render](figures/track-a/a4_combined_check.png). Shapefiles, FBX (`campus_roads.fbx`) and Blender file: [`exercises/track_a/a4/`](exercises/track_a/a4/).

**Reflection**

- **What did you do?**
  I drew a boundary around the campus and got the OSM data for it. I took the parking areas from the multipolygons, clipped the road lines and buffered them per road type with half the road width (from 5 m for primary roads to 1 m for footpaths), using a Buffered field so no road was done twice. In Blender I imported the shapefiles, extruded them 0.3 m down and exported an FBX. The steps are again scripts in the exercise folder.
- **What did you struggle with, and how did you solve it?**
  Getting the OSM data was the hard part. QuickOSM would not start from my script outside the QGIS window, and when I tried the Overpass API myself the server refused my request and two others gave a database error. In the end I downloaded the same data from the OpenStreetMap API as an .osm file and opened that in QGIS, which gives the same layers, but not the 300 fields from the guide. The buffers also overlap at every crossing, which flickers in a 3D viewer, so I dissolved them into one surface. To check the extrusion I compared the volume with area x 0.3 m. For the parking it came out 10 % too low, because one of the 400 parking parts was inside out after Recalculate Outside. Now I flip every part on its own.
- **How useful is it for your own digital twin? Will you use it in your final?**
  Yes, this one I will use. In my drone corridor twin roads and parking are places where people and cars are, so they count for the ground risk under the flight path. The buffer per road type is a simple way to turn OSM lines into areas, and I can do it in QGIS or Python for the web viewer. I also learned to have a backup for Overpass.

### Exercise A5: Twinmotion

**Result**

![Exercise A5 result: my new building with water in the courtyard, rows of lindens along the road and the existing 3D BAG buildings, OSM roads and parking on the AHN landscape in Twinmotion](figures/track-a/a5_result.png)

Short fly around video (10 s, 1280 x 720): [a5_flyaround.mp4](figures/track-a/a5_flyaround.mp4).

The Twinmotion project itself (a5_campus.tm, 36 MB) is not in the repo, to keep the repository small; the import values are in [`exercises/track_a/README.md`](exercises/track_a/README.md).

**Reflection**

- **What did you do?**
  I put all parts from A1 to A4 together in Twinmotion 2026.1: the landscape from my DTM heightmap (4033 m, amplitude 2 m so the flat roads stay above the terrain), the roads and parking, the 3D BAG buildings and my new building. Later I dug out the courtyard and filled it with water, added two rows of lindens, some painted tree groups and a bicycle path, and made an image and a 10 s video.
- **What did you struggle with, and how did you solve it?**
  Every file behaved differently. The OBJ buildings came in 100 times too small, so I needed the 10000 % scale from the guide after all, and the 90 degree rotation from the guide turned my roads into a standing wall, so I set it back to 0. My own building was on the other side of the origin than in Blender because the y axis flips on import, so I compared it with my A4 check render to be sure nothing was mirrored. For the trees, Scatter filled the whole map, also the roofs, so I deleted it and painted a few groups by hand. The water took longest: after digging the courtyard the first video still showed grass. It turned out every video keyframe remembers which objects are hidden, and the water was hidden in all of them, so I had to switch it on per keyframe.
- **How useful is it for your own digital twin? Will you use it in your final?**
  Only partly. It shows nicely how a new building fits on the campus, and a fly through from the UT to MST could show the hospital where the drone flies. But it has no live data and no queries, and my final will be a web viewer, so at most I would use it for one presentation video. What I keep is checking every import against a known reference.

---

## Track B – advanced

### Exercise B1: Cross-domain digital twin

**Result**

![Exercise B1 result: print layout of tree canopy within 25 m of each building in Twekkelerveld](figures/track-b/b1_result.png)

![Exercise B1: 3D map view in QGIS, buildings extruded by height_m](figures/track-b/b1_3d_view.png)

Code, GeoPackage, manifest, provenance table, figures of record and my answers to the 20 questions: [`exercises/b1_neighbourhood_twin/`](exercises/b1_neighbourhood_twin/). The answers are in [`answers_questions.md`](exercises/b1_neighbourhood_twin/outputs/answers_questions.md).

Main figures from my run (12-12-2026): 2571 buildings in use, 2385 dwellings, 87.5 % of the buildings matched to a 3D BAG height, 1.84 million m3 gas and 4.91 GWh electricity per year (modelled), 12.72 GWh/yr rooftop PV potential, 8.5 % tree canopy and 100 % of the homes within 400 m of a bus stop.

**Reflection**

- **What did you do?**
  I built the small twin of Twekkelerveld from open data only. I ran the scripts 01 to 06 and completed the TODOs, like stripping the NL.IMBAG.Pand prefix so BAG and 3D BAG join, the roof groupby, the PV formula and the canopy condition. After every part I compared my output with the reference values and they matched. In QGIS I styled the buildings by canopy within 25 m and made the print layout and the 3D view.
- **What did you struggle with, and how did you solve it?**
  The roof aggregation was the most confusing part. I did not get why the roof areas should be taken with "first", until I saw in the 3D BAG table that one building has several roof rows that all repeat the same area, so summing gives far too much. The canopy threshold also surprised me: 2 m gives 11.5 % and 5 m gives 5.2 %, so one assumed number doubles the result. I also copied the grey "not available" layer into my canopy map, but nothing was grey because every building has a canopy value, so I took it out of the legend. And QGIS saved absolute paths to my laptop in the project file, so I changed them to relative paths before uploading.
- **How useful is it for your own digital twin? Will you use it in your final?**
  Very useful, because Twekkelerveld lies inside the corridor of my drone twin between the UT and MST, and BAG, 3D BAG and AHN are the core of my project. I can reuse the BAG and 3D BAG join and the canopy mask, which for me are obstacle heights. I also want the provenance row per column, because my ground risk layer mixes registered, modelled and assumed data, and the operator should see which is which.

### Exercise B2: Sensor data integration

**Result**

![Exercise B2 result: the temperature twin for SMC_19460 with map, data age warning, statistics and chart](figures/track-b/b2_result.png)

![Exercise B2: GET /api/twin executed in the FastAPI docs, 200 response with the sensor JSON](figures/track-b/b2_api_docs.png)

Experiments: threshold set to 7 °C, below the current reading, so the twin says "Above teaching threshold" while the measurement stays the same ([screenshot](figures/track-b/b2_threshold_experiment.png)), and the same code connected to the second sensor OHN_tw-5004 next to the UT campus ([screenshot](figures/track-b/b2_second_sensor.png)).

Code: [`exercises/b2_sensor_twin/`](exercises/b2_sensor_twin/).

**Reflection**

- **What did you do?**
  I built the temperature twin from the workshop: a FastAPI backend that reads box SMC_19460 from the RIVM Samen Meten API, checks the datastream, caches it for five minutes and serves it to a page with the latest value, a Leaflet map and the last 24 observations. I compared the value with the RIVM API directly and did the experiments with the threshold and with another sensor (OHN_tw-5004). As my own extension I added a chart, the minimum, maximum and average, and a line that says how old the latest observation is.
- **What did you struggle with, and how did you solve it?**
  When I first opened the twin, SMC_19460 showed "Old observation". I thought my code was wrong, but the RIVM API also had nothing newer than 10 December, so the sensor had stopped sending. You only notice that in the small status line, so I added the age line with a warning. The data also has gaps, and my first chart connected the points across an eleven hour gap, which looked like a smooth warming trend that was never measured. Now the line breaks when there is more than two hours between observations. A smaller thing: I had to restart the server after every change in config.json, because --reload only watches the Python files.
- **How useful is it for your own digital twin? Will you use it in your final?**
  Yes, the structure is very close to what I need. My drone corridor twin already has a small FastAPI backend with a live wind endpoint, and this showed me how to do it more carefully: keep the API behind my own backend, cache it, keep the observation time and flag old data. A drone operator should never see a two-day-old value as live conditions. The RIVM sensors measure at street level, so for wind at flight altitude I use a forecast model, but I might show the nearest sensors as a ground check.


## How I used AI

- **Which tools and for what:** I used Claude (Claude Code in the terminal) mainly to write the Python scripts, so the coding went faster. The ideas and the steps come from the exercise guides; the AI helped me turn them into scripts that work on my Mac. The scripts are in [`exercises/track_a/scripts/`](exercises/track_a/scripts/).
- **Example:** I work on a Mac and TerreSculptor, which the guide uses in exercise A1, only runs on Windows. So I asked for a Python script that does the same thing as TerreSculptor: read the AHN raster, fill the no-data holes, cut it to 4033 x 2017 px and save it as a 16 bit grayscale PNG for Twinmotion. It wrote `a1_heightmap.py` with rasterio, numpy and Pillow. I ran it, opened the PNG and checked the size and height range against the AHN data before I used it.
- **Where it was wrong or not useful:** The first version of the script made the heightmap from the DSM, like the guide, and that put the trees and buildings into the terrain. I only saw this when I put the 3D BAG buildings on top, so I switched it to the DTM. The first heightmap was also squeezed to 4033 px from an area of about 4150 m, so one pixel was not 1 m and the landscape size I typed in Twinmotion did not match. I fixed the script to cut exactly 4033 x 2017 m at 1 m per pixel. So I learned to check every output myself instead of trusting it.
