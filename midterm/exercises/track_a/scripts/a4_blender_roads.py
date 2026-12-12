"""A4 part 2 (Blender + BlenderGIS): road network shapefiles -> 3D road network FBX.
  Blender --background --python a4_blender_roads.py
Guide: import the shapefiles (GIS -> Import -> Shapefile), select all, Tab, extrude Z -0.3,
Smart UV Project, Normals -> Recalculate Outside, export FBX (X forward, Z up).
Same georef origin as A1/A2 (RD 255575, 473875) so everything lines up in Twinmotion.
"""
import importlib
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent
A4 = ROOT / "a4"
ORIGIN = (255575.0, 473875.0)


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

bpy.ops.wm.read_homefile(use_empty=True)  # factory settings would switch BlenderGIS off
gs = importlib.import_module("BlenderGIS-master.geoscene")
geo = gs.GeoScene(bpy.context.scene)
geo.crs = "EPSG:28992"
geo.setOriginPrj(*ORIGIN)

objs = []
for name, col in [("roads_tess", (0.18, 0.18, 0.2, 1)), ("parking_tess", (0.45, 0.45, 0.48, 1))]:
    bpy.ops.importgis.shapefile(filepath=str(A4 / "shapefiles" / f"{name}.shp"),
                                shpCRS="EPSG:28992", elevSource="NONE")
    o = bpy.data.objects[name]
    o.name = name.replace("_tess", "")
    m = bpy.data.materials.new(o.name)
    m.diffuse_color = col
    m.use_nodes = True
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = col
    o.data.materials.append(m)
    objs.append(o)
    print("imported", o.name, len(o.data.polygons), "faces")

for o in objs:
    bm = bmesh.new()
    bm.from_mesh(o.data)
    for v in bm.verts:  # tessellate wrote z = 0 already, make sure
        v.co.z = 0.0
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.001)   # M -> By Distance
    faces = list(bm.faces)
    res = bmesh.ops.extrude_face_region(bm, geom=faces)        # E
    verts = [e for e in res["geom"] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=verts, vec=Vector((0, 0, -0.3)))  # Move Z -0.3
    bm.faces.ensure_lookup_table()
    parts, flipped = orient_islands(bm)                          # Recalculate Outside
    # (one flip for the whole mesh was not enough: some parking areas stayed inside out,
    #  which showed up as a 10 % too small volume)
    vol = bm.calc_volume(signed=True)
    print(o.name, "parts", parts, "flipped", flipped)
    bm.to_mesh(o.data)
    bm.free()
    print(o.name, "after extrude:", len(o.data.vertices), "verts", len(o.data.polygons), "faces",
          "volume m3", round(abs(vol)))
    # Smart UV Project
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=1.15192, island_margin=0.0)
    bpy.ops.object.mode_set(mode="OBJECT")

bpy.ops.wm.save_as_mainfile(filepath=str(A4 / "a4_roads.blend"))
for o in objs:
    o.select_set(True)
bpy.ops.export_scene.fbx(filepath=str(A4 / "campus_roads.fbx"), use_selection=True,
                         axis_forward="X", axis_up="Z")
print("exported campus_roads.fbx")
