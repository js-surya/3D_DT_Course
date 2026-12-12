"""A1 in Blender (run headless):
  Blender --background --python a1_blender_buildings.py

Same steps as the guide: import the two 3D BAG LoD2.2 OBJ tiles (Up axis Z, no split),
join them, move them from RD New coordinates to the origin, separate by loose parts
and export one OBJ. The guide sets the median to 0; I subtract the centre of my AHN
terrain instead (x, y) and NAP 30 m (campus ground level) for z, so the buildings, the
heightmap, the roads (A4) and my own building (A3) line up
in Twinmotion in A5.
"""
import json
import time
from pathlib import Path

import bpy
import bmesh

ROOT = Path(__file__).resolve().parent.parent / "a1"
TILES = [ROOT / "3dbag/8-960-664-obj/8-960-664-LoD22-3D.obj",
         ROOT / "3dbag/8-968-664-obj/8-968-664-LoD22-3D.obj"]
info = json.loads((ROOT / "terrain_dtm_heightmap_info.json").read_text())
CX, CY = info["centre_rd_new"]
# z = 0 at the campus ground level (AHN DTM median around Horst/Carre 29.8 m and my A2 plot
# 30.5 m); first I used the lowest terrain point (21.8 m), which would put the buildings ~8 m
# higher than the roads and my new building, which start at z = 0
CZ = 30.0

t0 = time.time()
bpy.ops.wm.read_factory_settings(use_empty=True)

for tile in TILES:
    bpy.ops.wm.obj_import(filepath=str(tile), up_axis="Z", forward_axis="Y",
                          use_split_objects=False, use_split_groups=False)
    print("imported", tile.name, "objects now:", len(bpy.data.objects))

objs = [o for o in bpy.data.objects if o.type == "MESH"]
for o in objs:
    o.select_set(True)
bpy.context.view_layer.objects.active = objs[0]
bpy.ops.object.join()
campus = bpy.context.view_layer.objects.active
campus.name = "UT_campus_3DBAG_LoD22"

# move from RD New to the local origin (centre of the terrain)
me = campus.data
for v in me.vertices:
    v.co.x -= CX
    v.co.y -= CY
    v.co.z -= CZ
me.update()
campus.rotation_euler = (0, 0, 0)
print(f"joined and moved to origin ({time.time() - t0:.0f} s), vertices: {len(me.vertices)}")

# merge duplicate vertices so each building becomes one loose part
bm = bmesh.new()
bm.from_mesh(me)
before = len(bm.verts)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.001)
bm.to_mesh(me)
bm.free()
print("merge by distance removed", before - len(me.vertices), "vertices")

bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.separate(type="LOOSE")
bpy.ops.object.mode_set(mode="OBJECT")
buildings = [o for o in bpy.data.objects if o.type == "MESH"]
print(f"separated into {len(buildings)} objects ({time.time() - t0:.0f} s)")

out = ROOT / "campus_buildings_lod22.obj"
bpy.ops.wm.obj_export(filepath=str(out), export_selected_objects=False,
                      forward_axis="Y", up_axis="Z", export_materials=True)
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "a1_campus_buildings.blend"))
print("exported", out, f"total {time.time() - t0:.0f} s")
