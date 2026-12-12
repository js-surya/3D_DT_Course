"""Part 6, 3D view: extrude the buildings by height_m and open a 3D map view.
Run inside QGIS:  QGIS --project twin_twekkelerveld.qgz --code scripts/08_qgis_3d.py
The script writes the screen position of the 3D view to outputs/3d_rect.txt so that
the view can be captured with screencapture afterwards.
"""
import traceback
from pathlib import Path

from qgis.core import QgsProject, QgsProperty, QgsAbstract3DSymbol, QgsVector3D
from qgis.PyQt.QtCore import QTimer, QPoint
from qgis.PyQt.QtGui import QColor
from qgis.utils import iface
from qgis._3d import QgsPolygon3DSymbol, QgsVectorLayer3DRenderer, QgsPhongMaterialSettings

project = QgsProject.instance()
OUTDIR = Path(project.homePath()) / "outputs"
log = open(OUTDIR / "qgis_3d.log", "w")
canvas = None
try:
    bld = [l for l in project.mapLayers().values() if l.name().startswith("Tree canopy")][0]
    sym = QgsPolygon3DSymbol()
    mat = QgsPhongMaterialSettings()
    mat.setDiffuse(QColor(230, 225, 210))
    mat.setAmbient(QColor(120, 115, 105))
    sym.setMaterialSettings(mat)
    props = sym.dataDefinedProperties()
    props.setProperty(QgsAbstract3DSymbol.Property.ExtrusionHeight, QgsProperty.fromField("height_m"))
    sym.setDataDefinedProperties(props)
    bld.setRenderer3D(QgsVectorLayer3DRenderer(sym))
    bld.triggerRepaint()
    canvas = iface.createNewMapCanvas3D("3D view Twekkelerveld")
    log.write("canvas created\n")
    # make the 3D view big so the screenshot has a usable resolution
    from qgis.PyQt.QtWidgets import QApplication, QDockWidget
    for w in QApplication.allWidgets():
        if "3D view Twekkelerveld" in (w.windowTitle() or ""):
            log.write("found %s floating=%s\n" % (type(w).__name__, getattr(w, "isFloating", lambda: "-")()))
            if isinstance(w, QDockWidget):
                w.setFloating(True)
            if isinstance(w, QDockWidget) or w.isWindow():
                w.resize(1500, 950)
                w.move(60, 60)
except Exception:
    log.write(traceback.format_exc())
log.flush()


def set_camera():
    try:
        b = [l for l in project.mapLayers().values() if l.name().startswith("Twekkelerveld")][0].extent()
        cam = canvas.cameraController()
        p = QgsVector3D(b.center().x(), b.center().y(), 0)
        if hasattr(cam, "setLookingAtMapPoint"):
            cam.setLookingAtMapPoint(p, 1400, 55, 25)
        else:
            o = canvas.mapSettings().origin()
            cam.setLookingAtPoint(QgsVector3D(p.x() - o.x(), p.y() - o.y(), 0), 1400, 55, 25)
        log.write("camera set\n")
    except Exception:
        log.write(traceback.format_exc())
    log.flush()
    QTimer.singleShot(12000, write_rect)


def write_rect():
    try:
        g = canvas.mapToGlobal(QPoint(0, 0))
        (OUTDIR / "3d_rect.txt").write_text(f"{g.x()},{g.y()},{canvas.width()},{canvas.height()}")
        log.write("rect written\n")
    except Exception:
        log.write(traceback.format_exc())
    log.close()


if canvas is not None:
    QTimer.singleShot(5000, set_camera)
