# Exercises – Answer Sheet

### LIST OF EXERCISES

**Student name:** Surya JS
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
  I downloaded the AHN height data for the UT campus (4150 x 2050 m, RD New 253500-257650 / 472850-474900) from the PDOK WCS and the two 3D BAG OBJ tiles from the guide, 8-960-664 and 8-968-664 (LoD2.2). TerreSculptor only runs on Windows and the version I had is a 10 minute demo, so I did the same steps with a Python script (rasterio): fill the no-data holes, cut out 4033 x 2017 m around the centre (the same pixel size as in the guide, 1 m per pixel) and save it as a 16 bit grayscale PNG. The Blender part I wrote as a bpy script so I could run it again: import both OBJ tiles with Z up, join them, move them from RD New to the origin, merge by distance, separate by loose parts (3261 objects) and export one OBJ. To check the result I put the heightmap on a subdivided plane with a displace modifier under the buildings and rendered it.
- **What did you struggle with, and how did you solve it?**
  The PDOK WCS refused my first request because the output may be at most 4000 pixels wide, so I downloaded the area in two halves and merged them with GDAL. My first heightmap was made from the DSM (surface model), but that includes the trees and buildings, so the terrain became very spiky (69 m height range) and the 3D BAG buildings disappeared inside it. I switched to the DTM (bare ground, 18.5 m range), which is what you want under separate building models. My first PNG also squeezed the whole 4150 x 2050 m into 4033 x 2017 px; because Twinmotion only asks for the largest dimension of a landscape, that would stretch the terrain by about 1 % in one direction, so I cut it to exactly 4033 x 2017 m instead. The height of the buildings was the second problem: I first moved them down by the lowest point of the terrain (NAP 21.8 m). When I started the roads and my own building, which start at z = 0, I worked out that the campus ground is around NAP 30 m, so the buildings would have stood about 8 m higher than the rest. I took the median ground height around the Horst and Carre (NAP 29.8 m) and my plot (30.5 m) from the DTM and used NAP 30 m as zero for all exercises. The combined check in A4 shows that the parts now line up.
- **How useful is it for your own digital twin? Will you use it in your final?**
  Useful, because AHN and 3D BAG are the base of my drone corridor twin anyway. For the final I will not use the heightmap PNG, because CesiumJS can show the 3D BAG tiles and a terrain directly. What I will keep is the choice DTM vs DSM: for the flying height and obstacles I need the DSM (trees, buildings), for the ground under the models the DTM. The local origin and the height offset are also something to write down in the final, because mixing RD New coordinates, NAP heights and a local scene gives exactly the floating or sinking models I had here.

### Exercise A2: QGIS to Blender (building plot with water)

**Result**

![Exercise A2 result: building ring after Knife Project in Blender, top view on the PDOK aerial photo as reference image, water hidden](figures/track-a/a2_result.png)

The plot in QGIS (plot outline yellow, building ring orange, water blue): [screenshot](figures/track-a/a2_qgis_plot.png). The same Blender view with the water visible: [screenshot](figures/track-a/a2_blender_water.png). Shapefiles, Blender file and scripts: [`exercises/track_a/a2/`](exercises/track_a/a2/).

**Reflection**

- **What did you do?**
  I drew the plot for the new building on the grass field north of the Horst parking, with the PDOK aerial photo as background (5 corners, 8165 m2, RD New). In QGIS I made the inward buffer for the water (flat end cap, miter join), the Difference for the building ring (5093 m2) and a water connection from the courtyard to the pond south of the parking, with its corners snapped on the courtyard edge. I exported the building and the water as shapefiles. In Blender I installed BlenderGIS from the GitHub zip, imported both shapefiles, deleted the two faces of the building and filled the ring between the outer and inner edges (5 quads), used Knife Project with the water to get the edges where the water goes under the building, and added the aerial photo (0.25 m) as reference image on the ground. I did the QGIS steps with PyQGIS and the Blender steps with a script that runs in the Blender window, so the result can be made again.
- **What did you struggle with, and how did you solve it?**
  My first plot reached far to the east, and then the courtyard became a thin strip at the east end, so I made the plot more compact. I also used a buffer of -15 m instead of the -20 m from the guide to keep a bigger courtyard (3072 m2, with -20 m it would be 1769 m2). Knife Project gave me the most trouble. The first tries cut nothing at all, also after I made sure the view was in top view first. It only worked with "Cut Through" on, probably because the water lies exactly on top of the building in the same plane. Then only one of the two cuts appeared: the corner of the water was exactly on the courtyard edge (because I snapped it in QGIS), so the knife did not split that edge. Moving the water 1 cm north while cutting fixed it, and now the face over the water is a clean separate quad. In the end the snapping that the guide recommends to avoid slivers is what made the knife fail.
- **How useful is it for your own digital twin? Will you use it in your final?**
  The QGIS part is the most useful for me: buffers, differences and snapping are what I also need for the no-fly and buffer zones around the hospital and the landing site in my drone corridor. Getting georeferenced GIS data into a 3D program with BlenderGIS is good to know, but in my final I work in CesiumJS with the data in real coordinates, so I probably will not go through Blender there. The reference image idea I can use when I need to check a 3D model against the real situation.

### Exercise A3: Creating a 3D building in Blender

**Result**

![Exercise A3 result: the new building in Blender, Material Preview, on the aerial photo](figures/track-a/a3_result.png)

Normals check with Face Orientation (front faces are see-through in Blender 5.3, wrong faces show red): [screenshot](figures/track-a/a3_normals_check.png). FBX export (X forward, Z up) and Blender file: [`exercises/track_a/a3/`](exercises/track_a/a3/).

**Reflection**

- **What did you do?**
  I continued with the building ring from A2 and made a Carre-like building: 4 floors of 4 m around the courtyard, the north wing along the cycle path 2 floors higher (24 m), and no ground floor where the water goes under the building, so that part is a bridge. For the windows I split the horizontal edges of every wall into parts of about 3 m, connected them, made an individual inset and pushed the glass 0.15 m in (1028 windows). The roofs got an inset of 0.5 m and were lowered 0.6 m so there is a parapet, and the west side got a glass entrance with a canopy. I used five materials (concrete wall, glass, roof, window frame, entrance glass), did merge by distance, Smart UV Project and exported it as FBX with X forward and Z up. I wrote it as a bmesh script on top of the A2 file, because I changed the design a few times and could then run it again.
- **What did you struggle with, and how did you solve it?**
  The windows first came out broken: grey slanted faces between the floors. I had subdivided the wall faces one by one, but the floors share their horizontal edges, so every edge was cut twice in different ways. Cutting each edge only once and then connecting the new points per wall solved it. The bigger problem showed up in the Face Orientation check. The north wing and some bands between the floors were red, also after Recalculate Outside. The reason was that the bmesh extrude keeps the old faces (in the Blender window E removes them), so there was a hidden floor slab inside the building at every level and the mesh was not closed (804 edges with more than two faces). After deleting those slabs the mesh was closed, but then the whole building was red: all normals pointed inwards. I checked the volume of the mesh (it came out negative) and flipped all faces. After that there were still small red faces at the window corners. When I checked the heights of the faces I also saw that two roof faces were not flat (between 14.7 and 15.4 m) after lowering the roof inside the parapet. I changed the script to set the roof exactly 0.6 m below the top of every roof part. After that run the red spots at the windows were gone and the roofs are flat except one corner next to the north wing that is 0.25 m higher. One narrow face at the west corner of the north wing still shows red in the check.
- **How useful is it for your own digital twin? Will you use it in your final?**
  For my drone twin I do not need to design new buildings, but I do need simple models of things that are not in 3D BAG, like the landing platform on the hospital roof or a drone hub on the campus. Extruding a footprint per floor and keeping the roof heights correct is exactly what I would do for that. The normals check is also a lesson for the final: models with flipped or double faces look fine in a render but cause trouble when you use them for something like line of sight or obstacle checks.

### Exercise A4: OSM to 3D model (road network)

**Result**

![Exercise A4 result: the 3D road network and parking areas of the UT campus in Blender](figures/track-a/a4_result.png)

All parts together as a check before Twinmotion (AHN terrain, 3D BAG buildings, OSM roads and my new building in orange): [render](figures/track-a/a4_combined_check.png). Shapefiles, FBX (`campus_roads.fbx`) and Blender file: [`exercises/track_a/a4/`](exercises/track_a/a4/).

**Reflection**

- **What did you do?**
  I drew a boundary around the campus (from the Hengelosestraat to the north side, RD New) and got all OSM data in that extent. From the multipolygons I took the parking areas (amenity parking or bicycle_parking, 186 polygons). The lines I clipped with the boundary, kept only a few fields and added the field Buffered. Then I buffered the roads per type with half the road width (primary 5 m, tertiary 3.5 m, residential 3 m, service 2.5 m, cycleways 2 m, tracks 1.5 m, footpaths 1 m), each time only the selected roads where Buffered is NULL, and set Buffered to 1. That gave 1390 road pieces and 377,371 m2 of road surface; what was left over were lines without a highway tag, like waterways, and 6 platforms. In Blender I imported the shapefiles with BlenderGIS, merged by distance, extruded them 0.3 m down, did Smart UV Project and Recalculate Outside, and exported an FBX with X forward and Z up. The steps are again scripts (PyQGIS and Blender) in the exercise folder.
- **What did you struggle with, and how did you solve it?**
  Getting the OSM data was the hard part. I installed QuickOSM 2.6 (it supports QGIS 4.4), but its tools would not start from my script outside the QGIS window ("Error creating algorithm from createInstance()"). When I then tried to get the data from the Overpass API myself, overpass-api.de refused my request and two other Overpass servers gave a database error. In the end I downloaded the same data (all keys, same extent) from the OpenStreetMap API as an .osm file and opened that in QGIS, which gives the same layers as QuickOSM: points, lines, multilinestrings and multipolygons. Because of that I did not get the 300 fields from the guide; the QGIS OSM reader keeps the other tags in one other_tags field. The second problem is that the buffers overlap at every crossing, and faces on top of each other flicker in a 3D viewer, so I dissolved them into one surface and cut the parking out where it lies under a road. BlenderGIS cannot import a polygon with holes as one face, so I tessellated the surfaces into triangles in QGIS first. To check the extrusion I compared the volume with area x 0.3 m. For the roads it fit (377,371 m2 x 0.3 m = 113,211 m3), but the parking came out 10 % too low while the top area was exactly right. The reason was one parking area (of 400 separate parts) that was inside out after Recalculate Outside, so its volume counted negative. I now check and flip every separate part on its own, and the parking volume fits too (28,655 m3).
- **How useful is it for your own digital twin? Will you use it in your final?**
  Yes, this one I will use. In my drone corridor twin the roads and parking areas are places where people and cars are, so they count for the ground risk under the flight path, and the busy roads are also places the drone should cross as quickly as possible. The buffer per road type is a simple way to turn OSM lines into areas with a realistic width, and I can do it in QGIS or in Python and export it to the web viewer instead of to Blender. I also learned to have a backup for Overpass, because my workflow broke when the server did not want to answer.

### Exercise A5: Twinmotion

**Result**

![Exercise A5 result: my new building with water in the courtyard, a row of lindens along the road and the existing 3D BAG buildings, OSM roads and parking on the AHN landscape in Twinmotion](figures/track-a/a5_result.png)

Short fly around video (10 s, 1280 x 720): [a5_flyaround.mp4](figures/track-a/a5_flyaround.mp4).

The Twinmotion project itself (a5_campus.tm, 36 MB) is not in the repo because of its size; the import values are in [`exercises/track_a/README.md`](exercises/track_a/README.md).

**Reflection**

- **What did you do?**
  I installed Twinmotion 2026.1 through the Epic Games Launcher and put all parts from A1 to A4 together in one scene. First the landscape from my DTM heightmap with largest dimension 4033 m. I used an amplitude of 2 m like the guide instead of the real 18.5 m, because my roads and the new building are flat at z = 0 and with the real relief parts of the roads would disappear under the terrain. I lowered the landscape 0.95 m so the campus ground is about at z = 0. Then I imported the roads and parking (FBX, keep hierarchy), the existing 3D BAG buildings (OBJ) and my new building (FBX), hid the default starting ground and landscape, saved the project and exported an image from the Media part.
- **What did you struggle with, and how did you solve it?**
  Every file behaved differently. The OBJ buildings came in 100 times too small (a 40 m wide campus), so I needed the scale of 10000 % from the guide after all, even though my file was already in metres. For the roads the guide rotates the FBX, but when I set a rotation of 90 degrees on X my road network became a standing wall, so I set it back to 0 because it was already right. After import the roads were not visible at all: the default starting ground and landscape of the template were lying over them, and after hiding those the roads and parking showed up. I also thought the landscape was placed with its corner on the origin, because in some views there was an empty edge right next to the origin marker. I moved it by half its size, but then the terrain slid away from under the roads and buildings and they were hanging over empty space, so I put it back to 0, 0. Finding my own building was also confusing: in the Twinmotion coordinates it is on the other side of the origin than in Blender (the y axis is flipped on the FBX import). To be sure nothing was mirrored I compared the result with my Blender check render from A4, and the fan shaped parking, the long parking strip and the big hall are in the same order around the building. Moving the camera with the mouse did not work well for me, so in the end I typed the camera position and angle in the XYZ panel of the viewport. With a low camera there was a white band over the bottom of the view; from about 400 m high it was gone, which is why my first image was quite steep. The final image is from 160 m with a pitch of -52 degrees, and there the band did not come back. Afterwards I made a short video (10 s) in the Media part with camera keyframes around the building; the first keyframe Twinmotion made was the default view at ground level, so I deleted it. In a second round I worked on the surroundings. I dug out the courtyard with the Dig tool of the landscape sculpting (10 m brush), turned the Starting Ground back on, set it to z = -1 m and gave it a water material, so the water shows where the terrain is lower than that, like in the courtyard (in the far views it also shows a bit at the edge of the map). The first water material (Lake 01) had to be downloaded before I could drag it on, and in the end it looked almost black, so I changed it to Lake 02 with 50 % translucency. For trees I placed two rows of littleleaf lindens with the Spacing tool, south of the building and along the road on the east side. When I started the second row the pen kept adding points to the first row, so that row ran over the road; I deleted it and drew every row as a separate object. I first tried the Scatter tool, but it filled the whole map with trees, also on roofs and parking, so I deleted that and painted a few small groups of amur cork trees on the lawns with the Paint tool. I also added a bicycle path on the road east of the building, but I could not see the bikes in the image or the video. I added a fourth, closer keyframe for the end of the video. Changing the camera values while a keyframe was selected did not change the keyframe, so I set the camera first and then added a new keyframe. The first export after this still showed grass in the courtyard. It turned out that every keyframe of the video remembers which objects are hidden, and the Starting Ground was hidden in all four of them, also in the new one, so I switched it on per keyframe and refreshed them. The bottom of the courtyard is not dug out evenly, so some lighter spots show through the water. The new image is taken from the same view as the last keyframe. I did not dig out the water connection to the pond and did not add people.
- **How useful is it for your own digital twin? Will you use it in your final?**
  Only partly. Twinmotion gives a nice picture of how a new building fits in the existing campus, and for my drone corridor twin a fly through along the route from the UT to MST would be a good way to show the hospital or the municipality where the drone flies. But it is a presentation tool: it has no live data (wind, flight status) and no queries, and the export is a still image or a video. My final twin will be a web viewer, so I would at most use Twinmotion for one presentation image or video, not as part of the twin itself. What I will keep from this exercise is the habit of checking every import (size, axes, position) against a known reference before trusting the scene.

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
  I built the small neighbourhood twin of Twekkelerveld from open data only. I ran the scripts 01 to 06 in a Python 3.12 environment and completed the TODOs: the filter on the representative point, stripping the NL.IMBAG.Pand prefix so BAG and 3D BAG join, the groupby on the roof parts, the PV formula, the canopy condition, the OSM tags and the provenance rows. After every part I compared my output with the reference values and they matched. In QGIS I styled the buildings by canopy within 25 m, made the print layout and the 3D view with the buildings extruded by height_m. I wrote a small PyQGIS script for the layout so I can export it again after a rerun. I also checked the canopy figure with zonal statistics (8.49 % against 8.5 % from the script) and tested the tree threshold for question 11.
- **What did you struggle with, and how did you solve it?**
  The roof aggregation was the most confusing part. I first did not get why the roof areas should be taken with "first", but after looking at the 3D BAG table I saw that one building has several roof part rows that all repeat the same building area, so summing gives far too much roof. The canopy threshold also surprised me: 2 m gives 11.5 % and 5 m gives 5.2 %, so one assumed number changes the result by a factor of two. I also copied the grey "buildings: not available" layer from the energy part into my canopy map, but when I checked the output nothing was grey: canopy_pct_25m has a value for every building, so the trick only makes sense for columns like gas_m3_yr where non-residential buildings are NULL. I took it out of the legend so the map does not suggest missing data that is not there. On the practical side, QGIS saved absolute paths to my laptop in the project file (twice, every time I saved it again), which would break for anyone else, so I changed them to relative paths before uploading. The 3D map view also has no button or function to save an image, so I had to make the view bigger and take a screenshot of it.
- **How useful is it for your own digital twin? Will you use it in your final?**
  Very useful, also because Twekkelerveld lies inside the corridor of my own medical drone twin between the UT and MST. The same open sources (BAG, 3D BAG, AHN) are the core of my project, so I can directly reuse the way the exercise joins BAG and 3D BAG on the pand_id, the fix for the DTM holes before computing heights above ground, and the canopy mask, which for me are obstacle heights instead of a green indicator. I also want to copy the idea of an area manifest and a provenance row per column, because my ground risk layer mixes registered data (BAG functions), modelled data (heights) and assumed weights, and the user (the drone operator or the hospital) should be able to see which is which. The opportunity score itself I will not use, but the weighting question (Q16) is the same problem as the weights in my ground risk map.

### Exercise B2: Sensor data integration

**Result**

![Exercise B2 result: the temperature twin for SMC_19460 with map, data age warning, statistics and chart](figures/track-b/b2_result.png)

![Exercise B2: GET /api/twin executed in the FastAPI docs, 200 response with the sensor JSON](figures/track-b/b2_api_docs.png)

Experiments: threshold set to 7 °C, below the current reading, so the twin says "Above teaching threshold" while the measurement stays the same ([screenshot](figures/track-b/b2_threshold_experiment.png)), and the same code connected to the second sensor OHN_tw-5004 next to the UT campus ([screenshot](figures/track-b/b2_second_sensor.png)).

Code: [`exercises/b2_sensor_twin/`](exercises/b2_sensor_twin/).

**Reflection**

- **What did you do?**
  I built the temperature twin from the workshop: a FastAPI backend that reads measurement box SMC_19460 from the RIVM Samen Meten API, checks that the datastream really is temperature in °C from the right box, caches the result for five minutes and serves it at /api/twin. The page in HTML, CSS and JavaScript shows the latest value, the sensor on a Leaflet map and the last 24 observations, and asks the backend again every minute. I tested the endpoint in /docs and compared the newest value with the RIVM API directly (7.33 °C at 03:00 UTC on 10 December in both). Then I did the experiments: with the threshold at 7 °C the label changed to "Above teaching threshold" without the measurement changing, and by only changing thing_id and datastream_id in config.json the same code showed OHN_tw-5004. As my own extension I added a chart of the observations, the minimum, maximum and average, and a line that says how old the latest observation is.
- **What did you struggle with, and how did you solve it?**
  When I first opened the twin, SMC_19460 showed "Old observation". I thought my code was wrong, but when I checked the RIVM API the newest observation there was also from 10 December, so the sensor had simply stopped sending data for more than two days. The twin was right to flag it, but you only notice this if you read the small status line, so I added the age line with a warning in the panel. The table also has gaps (nothing between 04:00 and 15:00 on 9 December). In my first version of the chart Chart.js connected the points across the gap, which looked like a smooth warming trend over eleven hours that was never measured. I changed the chart so that the line breaks when there is more than two hours between observations, so the gap stays visible. A smaller thing: for every experiment I had to restart the server after changing config.json, because the config is only read at startup and --reload only watches the Python files.
- **How useful is it for your own digital twin? Will you use it in your final?**
  Yes, the structure is very close to what I need. The first code for my drone corridor twin already has a small FastAPI backend with a live Open-Meteo wind endpoint, and this exercise showed me how to do that more carefully: keep the external API behind my own backend, cache it so I do not request it on every page load, keep the original observation time and flag old data instead of showing it as current. The stale SMC_19460 sensor is a good example of why that matters, because a drone operator should never see a two-day-old value as live conditions. The RIVM sensors themselves are less useful for me, because they measure temperature at street level and my routing needs wind at flight altitude, which I take from a forecast model. I might still show the nearest RIVM sensors as a ground check, for example OHN_tw-5004, which sits right next to the start of my corridor at the UT campus, since temperatures around 0 °C matter for battery performance.

