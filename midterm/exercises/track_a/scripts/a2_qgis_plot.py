"""A2 part 1 (QGIS): building plot north of the Horst complex, Carre-style ring with water.

Run with the QGIS python (headless):
  QT_QPA_PLATFORM=offscreen /Applications/QGIS-final-4_4_0.app/Contents/MacOS/python a2_qgis_plot.py

Steps from the guide, done with processing instead of clicking:
 1. new polygon layer (RD New) with the plot, vertices read off the PDOK aerial photo
 2. Buffer with a negative distance (-15 m, flat end cap, miter join) -> courtyard water
 3. Difference plot - buffer -> building ring
 4. extra water polygon from the courtyard to the pond south of the parking, snapped
    on the courtyard corners, then dissolved with the courtyard water
 5. export building and water to ESRI Shapefile
"""
import sys
from pathlib import Path

from qgis.core import (QgsApplication, QgsVectorLayer, QgsFeature, QgsGeometry,
                       QgsPointXY, QgsVectorFileWriter, QgsCoordinateTransformContext,
                       QgsProject)

QgsApplication.setPrefixPath("/Applications/QGIS-final-4_4_0.app/Contents/MacOS", True)
qgs = QgsApplication([], False)
qgs.initQgis()
sys.path.append("/Applications/QGIS-final-4_4_0.app/Contents/Resources/qgis/python/plugins")
import processing  # noqa: E402
from processing.core.Processing import Processing  # noqa: E402
Processing.initialize()

OUT = Path(__file__).resolve().parent.parent / "a2" / "shapefiles"
OUT.mkdir(parents=True, exist_ok=True)
BUFFER = -15  # guide example is -20, but my plot is only ~50-60 m deep, -20 left a very narrow courtyard


def memory_polygon(name, rings):
    lyr = QgsVectorLayer("Polygon?crs=EPSG:28992&field=id:integer", name, "memory")
    feats = []
    for i, ring in enumerate(rings, 1):
        f = QgsFeature(lyr.fields())
        f.setGeometry(QgsGeometry.fromPolygonXY([[QgsPointXY(x, y) for x, y in ring]]))
        f.setAttributes([i])
        feats.append(f)
    lyr.dataProvider().addFeatures(feats)
    return lyr


def save(layer, name):
    opts = QgsVectorFileWriter.SaveVectorOptions()
    opts.driverName = "ESRI Shapefile"
    err = QgsVectorFileWriter.writeAsVectorFormatV3(layer, str(OUT / f"{name}.shp"),
                                                   QgsCoordinateTransformContext(), opts)
    print("saved", name, err[0] == QgsVectorFileWriter.NoError)


# 1. the plot (5 corners, between the parking in the south and the cycle path in the north)
#    first try went further east (to x 255740) but then the courtyard became a thin sliver
plot = memory_polygon("plot", [[
    (255545, 473464), (255545, 473524), (255635, 473514),
    (255690, 473494), (255690, 473450), (255545, 473464)]])
print("plot area m2:", round(next(plot.getFeatures()).geometry().area()))

# 2. inward buffer = courtyard water
buffered = processing.run("native:buffer", {
    "INPUT": plot, "DISTANCE": BUFFER, "SEGMENTS": 5, "END_CAP_STYLE": 1,  # flat
    "JOIN_STYLE": 1, "MITER_LIMIT": 2, "DISSOLVE": False, "OUTPUT": "memory:"})["OUTPUT"]
court = next(buffered.getFeatures()).geometry()
print("courtyard area m2:", round(court.area()))

# 3. building ring
building = processing.run("native:difference", {
    "INPUT": plot, "OVERLAY": buffered, "OUTPUT": "memory:"})["OUTPUT"]
print("building footprint m2:", round(next(building.getFeatures()).geometry().area()))

# 4. water connection to the pond south of the parking (x ~255590-255603, pond at y ~473368)
#    the top two corners are snapped onto the courtyard's south edge
def south_edge_y(x):
    line = QgsGeometry.fromPolylineXY([QgsPointXY(x, 473400), QgsPointXY(x, 473520)])
    hit = court.intersection(line)
    return min(p.y() for p in hit.asPolyline()) if not hit.isEmpty() else None

x0, x1 = 255590, 255603
y0, y1 = south_edge_y(x0), south_edge_y(x1)
connector = memory_polygon("connector", [[(x0, 473366), (x1, 473366), (x1, y1), (x0, y0), (x0, 473366)]])
print("connector top snapped at", round(y0, 2), round(y1, 2))

merged = processing.run("native:mergevectorlayers", {
    "LAYERS": [buffered, connector], "CRS": "EPSG:28992", "OUTPUT": "memory:"})["OUTPUT"]
water = processing.run("native:dissolve", {"INPUT": merged, "FIELD": [], "OUTPUT": "memory:"})["OUTPUT"]
print("water area m2:", round(next(water.getFeatures()).geometry().area()))

# 5. export
save(plot, "plot")
save(building, "building")
save(water, "water")
qgs.exitQgis()
