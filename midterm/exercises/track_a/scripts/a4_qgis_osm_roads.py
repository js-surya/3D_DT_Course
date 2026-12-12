"""A4 part 1 (QGIS + QuickOSM): road network of the UT campus from OSM.

  PROJ_DATA=... QT_QPA_PLATFORM=offscreen /Applications/QGIS-final-4_4_0.app/Contents/MacOS/python a4_qgis_osm_roads.py

Guide steps, done with processing:
 1. boundary polygon around the campus (RD New)
 2. OSM data, all keys, extent of the boundary -> points, lines, multilines, multipolygons
 3. parking = multipolygons with amenity parking or bicycle_parking
 4. clip the lines with the boundary, delete the ~300 OSM fields, add field "Buffered"
 5. select by expression per road type where "Buffered" is NULL, buffer the selection with half
    the road width, set Buffered = 1, repeat until all roads are done (waterways etc. are skipped)
 6. export to shapefiles (RD New)
Extra (my own): the buffers overlap at every crossing (faces on top of each other flicker), so
the buffers are dissolved, parking is cut out where it overlaps a road, and both are
tessellated (BlenderGIS cannot import polygons with holes in one face).
"""
import sys
from pathlib import Path

from qgis.core import (QgsApplication, QgsVectorLayer, QgsProcessingFeatureSourceDefinition, QgsFeature, QgsGeometry, QgsPointXY,
                       QgsProject, QgsVectorFileWriter, QgsCoordinateTransformContext, QgsField,
                       QgsExpression, QgsFeatureRequest, QgsVectorLayerUtils)
from qgis.PyQt.QtCore import QMetaType

QgsApplication.setPrefixPath("/Applications/QGIS-final-4_4_0.app/Contents/MacOS", True)
app = QgsApplication([], False)
app.initQgis()
sys.path.append("/Applications/QGIS-final-4_4_0.app/Contents/Resources/qgis/python/plugins")
import processing  # noqa: E402
from processing.core.Processing import Processing  # noqa: E402
Processing.initialize()
from qgis._3d import Qgs3DAlgorithms  # noqa: E402  (provider with 3d:tessellate)
QgsApplication.processingRegistry().addProvider(Qgs3DAlgorithms(QgsApplication.processingRegistry()))

OUT = Path(__file__).resolve().parent.parent / "a4"
SHP = OUT / "shapefiles"
SHP.mkdir(parents=True, exist_ok=True)
project = QgsProject.instance()


def save(layer, name):
    opts = QgsVectorFileWriter.SaveVectorOptions()
    opts.driverName = "ESRI Shapefile"
    err = QgsVectorFileWriter.writeAsVectorFormatV3(layer, str(SHP / f"{name}.shp"),
                                                   QgsCoordinateTransformContext(), opts)
    print(f"saved {name}: {layer.featureCount()} features", "ok" if err[0] == 0 else err)


def run(alg, params):
    params.setdefault("OUTPUT", "memory:")
    return processing.run(alg, params)["OUTPUT"]


# 1. boundary, a bit wider than the campus (Hengelosestraat in the south to the north side)
boundary = QgsVectorLayer("Polygon?crs=EPSG:28992&field=id:integer", "boundary", "memory")
f = QgsFeature(boundary.fields())
f.setGeometry(QgsGeometry.fromPolygonXY([[QgsPointXY(x, y) for x, y in [
    (254150, 472850), (254200, 474350), (255300, 474550), (256300, 474350),
    (256350, 473100), (255600, 472750), (254150, 472850)]]]))
f.setAttributes([1])
boundary.dataProvider().addFeatures([f])
project.addMapLayer(boundary)
save(boundary, "boundary")

# 2. OSM data of the boundary extent.
# QuickOSM installed fine, but its processing tools fail outside the QGIS window in QGIS 4.4
# ("Error creating algorithm from createInstance()"), and overpass-api.de (the server QuickOSM
# uses) refused my own request for the data. So the same data (all keys, bbox of the boundary) was downloaded
# from the OSM API (api.openstreetmap.org/api/0.6/map) as campus.osm and opened with the
# QGIS OSM reader, which gives the same layers as QuickOSM: points, lines, multilinestrings,
# multipolygons.
from qgis.core import QgsProcessingContext  # noqa: E402
ctx = QgsProcessingContext()
ctx.setProject(project)
OSM = OUT / "osm" / "campus.osm"
layers = {n: QgsVectorLayer(f"{OSM}|layername={n}", n, "ogr")
          for n in ["points", "lines", "multilinestrings", "multipolygons"]}
for k, lyr in layers.items():
    print("OSM layer", k, lyr.featureCount(), "features,", len(lyr.fields()), "fields")
lines, polys = layers["lines"], layers["multipolygons"]
# (points and multilinestrings are deleted in the guide)

# 3. parking polygons
parking = run("native:extractbyexpression", {
    "INPUT": polys, "EXPRESSION": "\"amenity\" = 'bicycle_parking' OR \"amenity\" = 'parking'"})
parking = run("native:reprojectlayer", {"INPUT": parking, "TARGET_CRS": "EPSG:28992"})
parking = run("native:clip", {"INPUT": parking, "OVERLAY": boundary})
print("parking polygons:", parking.featureCount())

# 4. clip roads, RD New, keep only a few fields (QGIS cannot save > 250 fields), add Buffered
roads = run("native:reprojectlayer", {"INPUT": lines, "TARGET_CRS": "EPSG:28992"})
roads = run("native:clip", {"INPUT": roads, "OVERLAY": boundary})
keep = [n for n in ["osm_id", "highway", "name", "other_tags"] if roads.fields().indexOf(n) >= 0]
roads = run("native:retainfields", {"INPUT": roads, "FIELDS": keep})
roads.setName("roads")
project.addMapLayer(roads)  # "selected features only" needs the layer in the project
roads.startEditing()
roads.addAttribute(QgsField("Buffered", QMetaType.Type.Int))
roads.commitChanges()
print("roads (lines) clipped:", roads.featureCount(), "fields:", [f.name() for f in roads.fields()])
save(roads, "roads_lines")

# 5. buffer per road type (half the total width), mark them as done
RULES = [  # expression, half width in m
    ("\"highway\" IN ('motorway','trunk','primary','primary_link')", 5.0),
    ("\"highway\" IN ('secondary','secondary_link')", 4.0),
    ("\"highway\" IN ('tertiary','tertiary_link')", 3.5),
    ("\"highway\" IN ('residential','unclassified','living_street')", 3.0),
    ("\"highway\" = 'service'", 2.5),
    ("\"highway\" IN ('cycleway','busway','bus_guideway')", 2.0),
    ("\"highway\" IN ('track','bridleway')", 1.5),
    ("\"highway\" IN ('footway','path','pedestrian','steps','corridor')", 1.0),
]
pieces = []
for expr, half in RULES:
    roads.selectByExpression(f"{expr} AND \"Buffered\" IS NULL")
    n = roads.selectedFeatureCount()
    if n == 0:
        continue
    buf = processing.run("native:buffer", {
        "INPUT": QgsProcessingFeatureSourceDefinition(roads.id(), selectedFeaturesOnly=True),
        "DISTANCE": half, "SEGMENTS": 5, "END_CAP_STYLE": 0, "JOIN_STYLE": 0,
        "DISSOLVE": False, "OUTPUT": "memory:"}, context=ctx)["OUTPUT"]
    pieces.append(buf)
    roads.startEditing()
    idx = roads.fields().indexOf("Buffered")
    for fid in roads.selectedFeatureIds():
        roads.changeAttributeValue(fid, idx, 1)
    roads.commitChanges()
    print(f"buffered {n:4d} lines with {half} m  ({expr})")
left = [f["highway"] for f in roads.getFeatures() if f["Buffered"] is None or str(f["Buffered"]) == "NULL"]
from collections import Counter  # noqa: E402
print("not buffered (no road):", Counter(left).most_common(8))

merged = run("native:mergevectorlayers", {"LAYERS": pieces, "CRS": "EPSG:28992"})
save(merged, "roads_buffered")

# extra: dissolve, remove parking under roads, tessellate for Blender
roads_d = run("native:dissolve", {"INPUT": merged, "FIELD": []})
roads_d = run("native:clip", {"INPUT": roads_d, "OVERLAY": boundary})
parking_d = run("native:dissolve", {"INPUT": parking, "FIELD": []})
parking_d = run("native:difference", {"INPUT": parking_d, "OVERLAY": roads_d})
print("road surface m2:", round(sum(f.geometry().area() for f in roads_d.getFeatures())),
      "parking m2:", round(sum(f.geometry().area() for f in parking_d.getFeatures())))
save(parking, "parking")
save(run("3d:tessellate", {"INPUT": roads_d}), "roads_tess")
save(run("3d:tessellate", {"INPUT": parking_d}), "parking_tess")
project.addMapLayers([roads_d, parking_d])
roads_d.setName("roads"); parking_d.setName("parking")
app.exitQgis()
