# Track A: initial exercises 01 to 05 (UT campus)

All exercises use the same local origin so the parts line up in Twinmotion:

- x, y: RD New (EPSG:28992) minus **255575, 473875** (the centre of the terrain)
- z: NAP minus **30.0 m** (ground level on the campus, AHN DTM median around the Horst/Carre 29.8 m and my plot 30.5 m)

| Folder | Exercise | Main outputs |
|---|---|---|
| `a1/` | 01 Visualizing existing data | `terrain_dtm_heightmap_16bit.png` (+ `_info.json`), `campus_buildings_lod22.obj` (3261 buildings) |
| `a2/` | 02 QGIS to Blender | `shapefiles/` (plot, building, water), `aerial_ref.jpg` (+ `.jgw`), `a2_plot.blend` |
| `a3/` | 03 3D building in Blender | `new_building.fbx`, `a3_building.blend` |
| `a4/` | 04 OSM to 3D model | `shapefiles/`, `campus_roads.fbx` (roads + parking), `a4_roads.blend` |
| `a5/` | 05 Twinmotion | project `a5_campus_realistic.tm` kept outside the repo (37 MB), result image in `figures/track-a/a5_result.png` |
| `scripts/` | all steps | PyQGIS and Blender (bpy) scripts, run in the order below |

## Software

- QGIS 4.4 (its own python for the PyQGIS scripts)
- Blender 5.3 with BlenderGIS (GitHub master zip; `scripts/install_blendergis.py` does the same as Edit > Preferences > Add-ons > Install from Disk)
- Python 3.12 with rasterio, numpy, pillow (for the heightmap)

## Input data (not in the repo, too big)

- AHN DTM and DSM 0.5 m, PDOK WCS `https://service.pdok.nl/rws/actueel-hoogtebestand-nederland/wcs/v1_0`, coverage `dtm_05m` / `dsm_05m`, bbox 253500,472850,257650,474900 at 1 m, requested in two halves (the WCS allows max 4000 px) and merged with `gdalbuildvrt` / `gdal_translate` into `a1/ahn/dtm_1m.tif` and `dsm_1m.tif`
- 3D BAG v2025.09.03 OBJ tiles 8-960-664 and 8-968-664 (`https://data.3dbag.nl/v20250903/tiles/8/960/664/8-960-664-obj.zip`), unzipped in `a1/3dbag/`
- PDOK aerial photo (Actueel_orthoHR), bbox 255400,473300,255850,473600, 1800 x 1200 px (in `a2/`)
- OSM data: `https://api.openstreetmap.org/api/0.6/map?bbox=6.83867,52.23348,6.87140,52.25006` saved as `a4/osm/campus.osm` (OSM contributors, ODbL)

## Licences (all open, may be shared)

- AHN (Rijkswaterstaat / Het Waterschapshuis): CC0
- 3D BAG (3DGI / TU Delft): CC BY 4.0
- PDOK aerial photo (Beeldmateriaal Nederland): CC BY 4.0
- OpenStreetMap: ODbL, (c) OpenStreetMap contributors

## Run order

```
python scripts/a1_heightmap.py dtm                     # and dsm, for comparison
Blender -b --python scripts/a1_blender_buildings.py
Blender -b a1/a1_campus_buildings.blend --python scripts/a1_terrain_scene.py   # check scene
qgis-python scripts/a2_qgis_plot.py
qgis-python scripts/a2_qgis_map.py
Blender --python scripts/a2_blender_plot.py            # needs the window (Knife Project)
Blender -b a2/a2_plot.blend --python scripts/a3_building.py
qgis-python scripts/a4_qgis_osm_roads.py
Blender -b --python scripts/a4_blender_roads.py
Blender -b a1/a1_check_terrain_buildings.blend --python scripts/combined_check.py
```

`qgis-python` = `/Applications/QGIS-final-4_4_0.app/Contents/MacOS/python` with `QT_QPA_PLATFORM=offscreen`, `PROJ_DATA` (and for A4 `GDAL_DATA`) set to the folders inside the QGIS app. `render_workbench.py` and `gui_screenshot.py` make the screenshots. For the combined check picture of A4 I used `OBJECT 300 -1000 300 -250 -480 0 35 0.25 1 0.25` with `render_workbench.py`.

## A5 Twinmotion: values for the import

What I used in the end (Twinmotion 2026.1): landscape 4033 m with amplitude 2 m at position z = -0.95 m (x, y = 0), roads FBX with keep hierarchy and no rotation, buildings OBJ with collapse all and scale 10000 %, new building FBX without changes. The default Starting Landscape and Starting Base are hidden. The Starting Ground is used as the water level: z = -1 m with the material River 01 in a blue-green colour (#6FA3AD), made smaller to 140 x 70 m around the building, and the courtyard is dug out with Sculpt > Dig (brush 10 m, strength 100 %). Trees: two Spacing rows of littleleaf linden and a Paint layer of amur cork trees; a Bicycle path on the road east of the building. In Twinmotion the y axis of the FBX and OBJ is flipped, so the new building is at about y = +390 there (estimated from a top view, not measured). A flat box of 20000 x 20000 x 1 m with grass at position z = -5 m lies under the landscape, so the horizon is land and not empty. Materials: Clean brick 08 for the walls and Roof covering 01 for the roofs of the 3D BAG buildings, Roof covering 02 for my roof, Asphalt 4 for the roads, Concrete road 2 for the parking and Grass 2 for the landscape. Two Areas with trees (littleleaf linden and amur cork) are the woods next to the parking and north of the cycle path. The time of day is 16:22. The video (10 s, 1920 x 1080, 30 fps, compressed for the repo) has three keyframes: 175, 290, 45 (pitch -13, yaw 143), 90, 255, 42 (-13, 110) and 10, 305, 130 (-55, 71). The result image is a frame from the end of this video. The Starting Ground has to be visible in every keyframe, otherwise the water is missing in the video.

The notes I wrote before the import:


- **Landscape:** `a1/terrain_dtm_heightmap_16bit.png` (4033 x 2017 px, 1 m per pixel), largest dimension **4033 m**, amplitude **18.5 m** (DTM NAP 21.84 to 40.34 m). The centre of the landscape is the origin. Its lowest point is NAP 21.84 m, so its base has to sit 8.16 m below the zero of the models (z = -8.16 m).
- **Relief:** the roads and the new building are flat at z = 0, but the real ground on the campus goes from about 4 m lower to 2 m higher than that (NAP 26 to 32 m). With the real amplitude some roads will be under the landscape or float above it. The guide uses a near-flat landscape (amplitude 2 m), which avoids this; otherwise sculpt the terrain or lift the roads a bit.
- **Roads:** `a4/campus_roads.fbx`, exported X forward / Z up, top of the road at z = 0. The guide rotates it -90 degrees after import, check this against the map.
- **Existing buildings:** `a1/campus_buildings_lod22.obj`, in metres, Z up, ground at about z = 0. The guide scales them by 10000 and rotates 180 degrees for their file; mine are already in metres, so first check the size (a building should be about 10 to 25 m high).
- **New building:** `a3/new_building.fbx`, footprint x -33 to 115 m, y -425 to -351 m, 24 m high.
- In the water connection south of the building the terrain needs to be dug out (Sculpt terrain > Dig), see `a2/shapefiles/water.shp`.

## Credits

Based on the course guides by Dr Mila Koeva and Guus Verweij (University of Twente).
