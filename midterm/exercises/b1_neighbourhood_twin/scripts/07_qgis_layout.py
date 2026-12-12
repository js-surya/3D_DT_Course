"""Make the QGIS project and export the print layout (part 6) without clicking through QGIS.
Run with the Python that comes with QGIS:
  /Applications/QGIS-final-4_4_0.app/Contents/MacOS/python 07_qgis_layout.py
"""
import json
import sys
from pathlib import Path

from qgis.core import (QgsApplication, QgsProject, QgsVectorLayer, QgsRasterLayer,
                       QgsCoordinateReferenceSystem, QgsGraduatedSymbolRenderer,
                       QgsClassificationJenks, QgsStyle, QgsFillSymbol, QgsMarkerSymbol,
                       QgsSingleSymbolRenderer, QgsPrintLayout, QgsLayoutItemMap,
                       QgsLayoutItemLegend, QgsLayoutItemLabel, QgsLayoutItemScaleBar,
                       QgsLayoutPoint, QgsLayoutSize, QgsUnitTypes, QgsLayoutExporter,
                       QgsRectangle, QgsLayoutItemPicture)
from qgis.PyQt.QtGui import QFont, QColor

ROOT = Path(__file__).resolve().parent.parent
GPKG = ROOT / "data" / "processed" / "twin_twekkelerveld.gpkg"
OUT = ROOT / "outputs"

qgs = QgsApplication([], False)
qgs.initQgis()
project = QgsProject.instance()
project.setCrs(QgsCoordinateReferenceSystem("EPSG:28992"))


def gpkg_layer(name, title):
    lyr = QgsVectorLayer(f"{GPKG}|layername={name}", title, "ogr")
    if not lyr.isValid():
        sys.exit(f"could not load {name}")
    return lyr


# background: BRT Achtergrondkaart (PDOK WMTS)
brt_uri = ("contextualWMSLegend=0&crs=EPSG:28992&dpiMode=7&format=image/png&layers=grijs"
           "&styles=default&tileMatrixSet=EPSG:28992"
           "&url=https://service.pdok.nl/kadaster/brt-achtergrondkaart/wmts/v2_0?request%3DGetCapabilities%26service%3DWMTS")
brt = QgsRasterLayer(brt_uri, "BRT Achtergrondkaart (grijs)", "wms")
print("BRT background valid:", brt.isValid())

boundary = gpkg_layer("boundary", "Twekkelerveld boundary (CBS 2024)")
boundary.setRenderer(QgsSingleSymbolRenderer(QgsFillSymbol.createSimple(
    {"color": "0,0,0,0", "outline_color": "30,30,30", "outline_width": "0.6", "outline_style": "dash"})))

na = gpkg_layer("buildings", "buildings: not available")
na.setRenderer(QgsSingleSymbolRenderer(QgsFillSymbol.createSimple(
    {"color": "210,210,210", "outline_color": "160,160,160", "outline_width": "0.05"})))

bld = gpkg_layer("buildings", "Tree canopy within 25 m (%)")
renderer = QgsGraduatedSymbolRenderer("canopy_pct_25m")
renderer.setClassificationMethod(QgsClassificationJenks())
renderer.setSourceColorRamp(QgsStyle().defaultStyle().colorRamp("Greens"))
renderer.setSourceSymbol(QgsFillSymbol.createSimple({"outline_color": "90,90,90", "outline_width": "0.05"}))
renderer.updateClasses(bld, 5)
bld.setRenderer(renderer)

bus = gpkg_layer("bus_stops", "Bus stops (OSM)")
bus.setRenderer(QgsSingleSymbolRenderer(QgsMarkerSymbol.createSimple(
    {"name": "square", "color": "30,90,200", "size": "1.8", "outline_color": "white"})))

layers = [l for l in (brt, boundary, na, bld, bus) if l.isValid()]
project.addMapLayers(layers, False)
root = project.layerTreeRoot()
for lyr in [bus, boundary, bld, na, brt]:
    if lyr.isValid():
        root.addLayer(lyr)

# ---- print layout, A4 landscape
layout = QgsPrintLayout(project)
layout.initializeDefaults()
layout.setName("Canopy map")
page = layout.pageCollection().page(0)
page.setPageSize("A4", page.Orientation.Landscape)

ext = boundary.extent()
ext.grow(80)
m = QgsLayoutItemMap(layout)
m.attemptMove(QgsLayoutPoint(8, 22, QgsUnitTypes.LayoutMillimeters))
m.attemptResize(QgsLayoutSize(200, 168, QgsUnitTypes.LayoutMillimeters))
m.setLayers([bus, boundary, bld, na] + ([brt] if brt.isValid() else []))
m.setExtent(ext)
m.setFrameEnabled(True)
layout.addLayoutItem(m)
m.zoomToExtent(ext)

title = QgsLayoutItemLabel(layout)
title.setText("Twekkelerveld, Enschede: tree canopy around buildings")
title.setFont(QFont("Arial", 18, QFont.Weight.Bold))
title.adjustSizeToText()
title.attemptMove(QgsLayoutPoint(8, 7, QgsUnitTypes.LayoutMillimeters))
layout.addLayoutItem(title)

legend = QgsLayoutItemLegend(layout)
legend.setLinkedMap(m)
legend.setAutoUpdateModel(False)
lroot = legend.model().rootGroup()
lroot.clear()
for lyr in (bld, na, bus, boundary):
    lroot.addLayer(lyr)
legend.setTitle("Legend")
legend.attemptMove(QgsLayoutPoint(213, 22, QgsUnitTypes.LayoutMillimeters))
layout.addLayoutItem(legend)

figs = json.loads((OUT / "figures_of_record.json").read_text())
canopy = next((v for k, v in (figs.items() if isinstance(figs, dict) else []) if "canopy" in k), None)
info = QgsLayoutItemLabel(layout)
info.setText(
    "Mapped column: canopy_pct_25m\n"
    "Provenance class: derived (from a modelled\n"
    "canopy mask: AHN DSM - DTM >= 3 m, buildings masked)\n\n"
    "Grey buildings: no value (not available)\n\n"
    "Sources (retrieved 12-12-2026):\n"
    "- CBS Wijken en Buurten 2024 via PDOK (CC BY 4.0)\n"
    "- BAG via PDOK, 3D BAG (CC BY 4.0)\n"
    "- AHN DSM/DTM 0.5 m via PDOK WCS\n"
    "- Bus stops: (c) OpenStreetMap contributors (ODbL)\n"
    "- Background: BRT Achtergrondkaart (PDOK)\n\n"
    "Neighbourhood canopy cover: 8.5 % (modelled)\n"
    "CRS: EPSG:28992 (RD New)")
info.setFont(QFont("Arial", 8))
info.attemptMove(QgsLayoutPoint(213, 100, QgsUnitTypes.LayoutMillimeters))
info.attemptResize(QgsLayoutSize(80, 95, QgsUnitTypes.LayoutMillimeters))
layout.addLayoutItem(info)

sb = QgsLayoutItemScaleBar(layout)
sb.setStyle("Single Box")
sb.setLinkedMap(m)
sb.applyDefaultSize()
sb.setUnits(QgsUnitTypes.DistanceMeters)
sb.setNumberOfSegments(2)
sb.setUnitsPerSegment(250)
sb.setUnitLabel("m")
sb.attemptMove(QgsLayoutPoint(10, 193, QgsUnitTypes.LayoutMillimeters))
layout.addLayoutItem(sb)

project.layoutManager().addLayout(layout)

png = OUT / "b1_print_layout_canopy.png"
settings = QgsLayoutExporter.ImageExportSettings()
settings.dpi = 200
res = QgsLayoutExporter(layout).exportToImage(str(png), settings)
print("export result:", res, "->", png)

project.write(str(ROOT / "twin_twekkelerveld.qgz"))
print("project saved")
qgs.exitQgis()
