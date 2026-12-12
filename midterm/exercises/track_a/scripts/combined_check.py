"""Check that A1 (terrain + 3D BAG), A3 (new building) and A4 (roads) line up: append them
into one scene. Roads are lifted 0.4 m only for this check so they are not hidden by the terrain."""
from pathlib import Path
import bpy

ROOT = Path(__file__).resolve().parent.parent
for blend, names in [(ROOT / "a4" / "a4_roads.blend", ["roads", "parking"]),
                     (ROOT / "a3" / "a3_building.blend", ["new_building"])]:
    with bpy.data.libraries.load(str(blend)) as (src, dst):
        dst.objects = [n for n in src.objects if n in names]
    for o in dst.objects:
        bpy.context.scene.collection.objects.link(o)
        if o.name in ("roads", "parking"):
            o.location.z += 0.4
        o.color = {"roads": (0.2, 0.2, 0.22, 1), "parking": (0.5, 0.5, 0.52, 1)}.get(o.name, (0.95, 0.45, 0.2, 1))
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "combined_check.blend"))
print("combined saved")
