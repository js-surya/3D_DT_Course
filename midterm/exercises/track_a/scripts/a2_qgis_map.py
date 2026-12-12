"""A2: render the plot layers on top of the aerial photo with QGIS (for the report figure)."""
from pathlib import Path
from qgis.core import (QgsApplication, QgsRasterLayer, QgsVectorLayer, QgsProject, QgsMapSettings,
                       QgsMapRendererParallelJob, QgsRectangle, QgsFillSymbol, QgsCoordinateReferenceSystem)
from qgis.PyQt.QtCore import QSize
from qgis.PyQt.QtGui import QColor

QgsApplication.setPrefixPath("/Applications/QGIS-final-4_4_0.app/Contents/MacOS", True)
app = QgsApplication([], False)
app.initQgis()
A2 = Path(__file__).resolve().parent.parent / "a2"
crs = QgsCoordinateReferenceSystem("EPSG:28992")

aerial = QgsRasterLayer(str(A2 / "aerial_ref.jpg"), "PDOK aerial")
aerial.setCrs(crs)
layers = []
for name, fill, outline in [("water", "70,140,220,170", "20,60,160"), ("building", "235,120,60,200", "120,40,10")]:
    lyr = QgsVectorLayer(str(A2 / "shapefiles" / f"{name}.shp"), name, "ogr")
    lyr.setRenderer(lyr.renderer().clone())
    lyr.renderer().setSymbol(QgsFillSymbol.createSimple({"color": fill, "outline_color": outline, "outline_width": "0.6"}))
    layers.append(lyr)
plot = QgsVectorLayer(str(A2 / "shapefiles" / "plot.shp"), "plot", "ogr")
plot.renderer().setSymbol(QgsFillSymbol.createSimple({"style": "no", "outline_color": "255,255,0", "outline_width": "0.5", "outline_style": "dash"}))

ms = QgsMapSettings()
ms.setLayers([plot] + layers + [aerial])
ms.setDestinationCrs(crs)
ms.setExtent(QgsRectangle(255420, 473330, 255800, 473580))
ms.setOutputSize(QSize(1520, 1000))
ms.setBackgroundColor(QColor("white"))
job = QgsMapRendererParallelJob(ms)
job.start(); job.waitForFinished()
out = A2 / "a2_qgis_plot_map.png"
job.renderedImage().save(str(out))
print("saved", out)
app.exitQgis()
