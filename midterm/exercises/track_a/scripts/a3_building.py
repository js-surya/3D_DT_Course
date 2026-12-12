"""A3: turn the 2D building ring from A2 into a 3D building (Blender, bmesh).
  Blender --background a2/a2_plot.blend --python a3_building.py

Design (Carre-like, see guide 03):
 - ring of 4 floors x 4 m, the north wing (along the cycle path) 2 floors higher
 - no ground floor where the water passes under the building (a bridge part)
 - windows: horizontal edges of every wall subdivided (~3 m bays), inset individual,
   inner face = glass, set back 0.15 m
 - flat roofs with a 0.5 m parapet, a glass entrance and a canopy on the west side
 - normals recalculated, merge by distance, Smart UV Project, FBX export X forward / Z up
"""
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent
FLOOR = 4.0


def orient_islands(bm):
    """Recalculate Outside, then check every separate part: a closed part with outward
    normals has a positive volume, so flip the parts where it is negative."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    seen, flipped, total = set(), 0, 0
    for start in bm.faces:
        if start.index in seen:
            continue
        island, stack = [], [start]
        seen.add(start.index)
        while stack:
            f = stack.pop()
            island.append(f)
            for e in f.edges:
                for g in e.link_faces:
                    if g.index not in seen:
                        seen.add(g.index)
                        stack.append(g)
        vol = 0.0
        for f in island:
            vs = [v.co for v in f.verts]
            for i in range(1, len(vs) - 1):
                vol += vs[0].dot(vs[i].cross(vs[i + 1])) / 6.0
        total += 1
        if vol < 0:
            bmesh.ops.reverse_faces(bm, faces=island)
            flipped += 1
    return total, flipped
FLOORS = 4
EXTRA_NORTH = 2
BAY = 3.0

obj = bpy.data.objects["building"]
obj.name = "new_building"
me = obj.data
bm = bmesh.new()
bm.from_mesh(me)
bm.faces.ensure_lookup_table()


def centre(face):
    return face.calc_center_median()


# which footprint face is which: bridge = the knife-cut face over the water (x 255590-255603),
# north wing = the face with the highest centre
x_bridge = 255596.5 - 255575 - obj.location.x
bridge = min(bm.faces, key=lambda f: abs(centre(f).x - x_bridge) + abs(centre(f).y - (473466.5 - 473875 - obj.location.y)))
north = max(bm.faces, key=lambda f: centre(f).y)
bridge_xy = [v.co.xy.copy() for v in bridge.verts]
north_xy = centre(north).xy.copy()
print("footprint faces:", len(bm.faces))


def extrude_up(faces, dz, keep_orig=False):
    res = bmesh.ops.extrude_face_region(bm, geom=faces, use_keep_orig=keep_orig)
    verts = [e for e in res["geom"] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=verts, vec=Vector((0, 0, dz)))
    tops = [e for e in res["geom"] if isinstance(e, bmesh.types.BMFace)
            and all(abs(v.co.z - verts[0].co.z) < 1e-4 for v in e.verts) and abs(e.normal.z) > 0.5]
    # unlike E in the GUI, bmesh keeps the old faces: that left a slab inside the building at
    # every floor and the normals came out wrong, so remove them (except the ground floor)
    if not keep_orig:
        bmesh.ops.delete(bm, geom=faces, context="FACES_ONLY")
    return tops


# floors, one extrusion per floor so every floor has its own wall faces (needed for windows)
tops = list(bm.faces)
for i in range(FLOORS):
    tops = extrude_up(tops, FLOOR, keep_orig=(i == 0))
north_top = min(tops, key=lambda f: (centre(f).xy - north_xy).length)
for i in range(EXTRA_NORTH):
    north_top = extrude_up([north_top], FLOOR)[0]
bm.normal_update()

# passage under the bridge part: remove its ground floor, close the underside at 4 m
def in_bridge(co):
    return min((co.xy - p).length for p in bridge_xy) < 0.01

ground_bridge_faces = [f for f in bm.faces
                       if all(in_bridge(v.co) for v in f.verts) and max(v.co.z for v in f.verts) <= FLOOR + 1e-3]
bottom = [f for f in ground_bridge_faces if all(abs(v.co.z) < 1e-4 for v in f.verts)][0]
walls = [f for f in ground_bridge_faces if f is not bottom]
# edges of the bottom face that are shared with the neighbouring footprint faces need a new wall
shared = [e for e in bottom.edges if len([f for f in e.link_faces if f is not bottom and abs(f.normal.z) > 0.5]) > 0]
bot_verts = list(bottom.verts)
bmesh.ops.delete(bm, geom=walls + [bottom], context="FACES_ONLY")
def up(v):
    return min((u for u in bm.verts if abs(u.co.z - FLOOR) < 1e-4), key=lambda u: (u.co.xy - v.co.xy).length)
underside = bm.faces.new([up(v) for v in bot_verts])
for e in shared:
    a, b = e.verts
    bm.faces.new([a, b, up(b), up(a)])
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.001)
bmesh.ops.delete(bm, geom=[e for e in bm.edges if not e.link_faces], context="EDGES")
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_edges], context="VERTS")
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
print("after passage: faces", len(bm.faces))

# materials: 0 concrete wall, 1 glass, 2 roof, 3 window frame, 4 entrance
MATS = [("concrete_wall", (0.78, 0.76, 0.72, 1)), ("glass", (0.25, 0.45, 0.6, 1)),
        ("roof", (0.25, 0.25, 0.27, 1)), ("window_frame", (0.12, 0.12, 0.13, 1)),
        ("entrance_glass", (0.55, 0.75, 0.85, 1))]
me.materials.clear()
for name, col in MATS:
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.diffuse_color = col
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = col
        if name.endswith("glass"):
            bsdf.inputs["Roughness"].default_value = 0.05
            bsdf.inputs["Metallic"].default_value = 0.6
    me.materials.append(m)
for f in bm.faces:
    f.material_index = 2 if f.normal.z > 0.5 else 0

# windows: walls that are exactly one floor high, not the passage side walls or underside
walls = [f for f in bm.faces if abs(f.normal.z) < 0.1
         and abs(max(v.co.z for v in f.verts) - min(v.co.z for v in f.verts) - FLOOR) < 1e-3
         and not (min(v.co.z for v in f.verts) < 1e-3 and all(in_bridge(v.co) for v in f.verts))]
print("wall faces for windows:", len(walls))
# split every horizontal wall edge once into ~3 m pieces (floors share these edges, so doing it
# per face gave broken faces between the floors), then connect the new top and bottom vertices
hedges = {e for f in walls for e in f.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-4}
for e in list(hedges):
    n = max(1, round(e.calc_length() / BAY))
    if n > 1:
        bmesh.ops.bisect_edges(bm, edges=[e], cuts=n - 1)
for f in walls:
    zmin = min(v.co.z for v in f.verts)
    bot = [v for v in f.verts if abs(v.co.z - zmin) < 1e-4]
    top = [v for v in f.verts if abs(v.co.z - zmin) >= 1e-4]
    d = (bot[-1].co - bot[0].co).normalized() if len(bot) > 1 else Vector((1, 0, 0))
    o = bot[0].co
    bot.sort(key=lambda v: (v.co - o).dot(d))
    top.sort(key=lambda v: (v.co - o).dot(d))
    if len(bot) == len(top) and len(bot) > 2:
        for vb, vt in list(zip(bot, top))[1:-1]:
            bmesh.ops.connect_vert_pair(bm, verts=[vb, vt])
bm.faces.ensure_lookup_table()
win_faces = [f for f in bm.faces if abs(f.normal.z) < 0.1
             and abs(max(v.co.z for v in f.verts) - min(v.co.z for v in f.verts) - FLOOR) < 1e-3
             and not (min(v.co.z for v in f.verts) < 1e-3 and all(in_bridge(v.co) for v in f.verts))]
for f in win_faces:
    f.material_index = 3
res = bmesh.ops.inset_individual(bm, faces=win_faces, thickness=0.35, depth=-0.15)
for f in res["faces"]:
    f.material_index = 3  # the ring around each window = frame
for f in win_faces:
    f.material_index = 1  # the inner faces stay the same objects -> glass
print("windows:", len(win_faces))

# entrance: the ground floor windows of the west facade become one glass entrance
west_x = min(v.co.x for v in bm.verts)
entr = [f for f in win_faces if abs(centre(f).x - west_x) < 0.5 and centre(f).z < FLOOR
        and abs(f.normal.x) > 0.9]
entr = sorted(entr, key=lambda f: centre(f).y)
mid = entr[len(entr) // 2 - 1: len(entr) // 2 + 1] if len(entr) > 1 else entr
for f in mid:
    f.material_index = 4

# roofs: inset 0.5 m and lower the inner part 0.6 m -> parapet
roofs = [f for f in bm.faces if f.normal.z > 0.5 and centre(f).z > FLOOR + 1]
roof_z = {f: max(v.co.z for v in f.verts) for f in roofs}
regions = bmesh.ops.inset_region(bm, faces=roofs, thickness=0.5, depth=0.0, use_even_offset=True)
# set the inner roof exactly 0.6 m lower (moving the vertices gave roofs that were not flat)
for f in roofs:
    for v in f.verts:
        v.co.z = roof_z[f] - 0.6
for f in regions["faces"]:
    f.material_index = 0

bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.001)
# Face Orientation showed the whole building red (normals inside) after Recalculate Outside,
# a closed mesh with outward normals has a positive volume, so flip if it is negative
bm.faces.ensure_lookup_table()
parts, flipped = orient_islands(bm)
vol = bm.calc_volume(signed=True)
print("volume m3:", round(vol), "parts", parts, "flipped", flipped)
bm.to_mesh(me)
bm.free()

# canopy over the entrance (separate small object, joined later)
bpy.ops.mesh.primitive_cube_add(size=1)
canopy = bpy.context.active_object
canopy.name = "entrance_canopy"
ys = []
for f in me.polygons:
    if f.material_index == 4:
        ys.append(f.center.y)
cy = sum(ys) / len(ys) if ys else 0
canopy.scale = (3.0, 8.0, 0.3)
canopy.location = (obj.location.x + west_x - 1.5, obj.location.y + cy, 3.6)
canopy.data.materials.append(bpy.data.materials["roof"])
bpy.ops.object.transform_apply(scale=True)

# join, clean, normals, UVs
bpy.ops.object.select_all(action="DESELECT")
obj.select_set(True)
canopy.select_set(True)
bpy.context.view_layer.objects.active = obj
bpy.ops.object.join()
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.remove_doubles(threshold=0.001)
bpy.ops.uv.smart_project(angle_limit=1.15192, island_margin=0.002)
bpy.ops.object.mode_set(mode="OBJECT")
print("final:", len(me.vertices), "verts", len(me.polygons), "faces",
      "height", round(max(v.co.z for v in me.vertices), 1), "m")
print("materials:", [m.name for m in me.materials],
      [sum(1 for p in me.polygons if p.material_index == i) for i in range(len(me.materials))])

water = bpy.data.objects.get("water")
if water:
    wm = bpy.data.materials.new("water")
    wm.diffuse_color = (0.2, 0.4, 0.75, 1)
    water.data.materials.clear()
    water.data.materials.append(wm)
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "a3" / "a3_building.blend"))
bpy.ops.object.select_all(action="DESELECT")
obj.select_set(True)
bpy.ops.export_scene.fbx(filepath=str(ROOT / "a3" / "new_building.fbx"), use_selection=True,
                         axis_forward="X", axis_up="Z")
print("exported new_building.fbx")
