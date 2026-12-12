"""A2 part 2 (Blender + BlenderGIS): import the shapefiles, make the building ring,
knife project the water onto it and add the aerial photo as a reference image.

Run in the Blender GUI (Knife Project needs a 3D viewport):
  Blender --python a2_blender_plot.py
The scene georef origin is set to the centre of my A1 terrain (RD 255575, 473875) so that
the plot lands in the same place as the campus buildings from A1.
"""
import importlib
from pathlib import Path

import bpy
import bmesh

ROOT = Path(__file__).resolve().parent.parent
A2 = ROOT / "a2"
ORIGIN = (255575.0, 473875.0)

def main():
    gs = importlib.import_module("BlenderGIS-master.geoscene")
    geo = gs.GeoScene(bpy.context.scene)
    geo.crs = "EPSG:28992"
    geo.setOriginPrj(*ORIGIN)

    # GIS -> Import -> Shapefile, once for each layer
    for name in ["water", "building"]:
        bpy.ops.importgis.shapefile(filepath=str(A2 / "shapefiles" / f"{name}.shp"),
                                    shpCRS="EPSG:28992", elevSource="NONE")
    water = bpy.data.objects["water"]
    building = bpy.data.objects["building"]
    print("imported: water faces", len(water.data.polygons), "building faces", len(building.data.polygons))

    # building: delete the two faces (outer and inner) and fill only the ring between them,
    # outer edge i is connected with the opposite inner edge (F in the guide)
    bm = bmesh.new()
    bm.from_mesh(building.data)
    loops = [[v.co.copy() for v in f.verts] for f in bm.faces]
    areas = [f.calc_area() for f in bm.faces]
    outer, inner = (loops[0], loops[1]) if areas[0] > areas[1] else (loops[1], loops[0])
    bm.clear()
    ov = [bm.verts.new(c) for c in outer]
    iv = [bm.verts.new(c) for c in inner]
    # match every outer corner with the nearest inner corner (the buffer keeps the same corners)
    match = [min(range(len(iv)), key=lambda j: (iv[j].co - o.co).length) for o in ov]
    n = len(ov)
    for i in range(n):
        bm.faces.new([ov[i], ov[(i + 1) % n], iv[match[(i + 1) % n]], iv[match[i]]])
    bm.normal_update()
    bm.to_mesh(building.data)
    bm.free()
    print("building ring faces:", len(building.data.polygons))

    # reference image (PDOK aerial 0.25 m, RD 255400-255850 x 473300-473600) flat on the ground
    img = bpy.data.images.load(str(A2 / "aerial_ref.jpg"))
    ref = bpy.data.objects.new("reference_aerial", None)
    ref.empty_display_type = "IMAGE"
    ref.data = img
    ref.empty_display_size = 450.0  # image width in metres
    ref.location = (255625.0 - ORIGIN[0], 473450.0 - ORIGIN[1], -0.05)
    ref.empty_image_offset = (-0.5, -0.5)
    ref.hide_select = True  # not selectable, like the arrow button in the guide
    bpy.context.scene.collection.objects.link(ref)

    # Knife Project: water cuts edges into the building where it passes under it (top view)
    window, area, region = find_view3d()
    space = area.spaces.active
    space.clip_end = 10000
    space.shading.type = "SOLID"
    space.shading.color_type = "OBJECT"
    space.overlay.show_floor = False
    water.color = (0.25, 0.5, 0.9, 1)
    building.color = (0.92, 0.5, 0.25, 1)
    with bpy.context.temp_override(window=window, area=area, region=region):
        bpy.ops.view3d.view_axis(type="TOP")
        bpy.ops.screen.screen_full_area()
    space = find_view3d()[1].spaces.active
    space.region_3d.view_location = (50.0, -400.0, 0.0)
    space.region_3d.view_distance = 330.0
    bpy.app.timers.register(knife, first_interval=1.0)
    return None


def find_view3d():
    for window in bpy.context.window_manager.windows:
        for area in window.screen.areas:
            if area.type == "VIEW_3D":
                return window, area, next(r for r in area.regions if r.type == "WINDOW")


def knife():
    water = bpy.data.objects["water"]
    building = bpy.data.objects["building"]
    window, area, region = find_view3d()
    with bpy.context.temp_override(window=window, area=area, region=region):
        bpy.ops.object.select_all(action="DESELECT")
        bpy.context.view_layer.objects.active = building
        building.select_set(True)
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        water.select_set(True)
        before = len(building.data.edges)
        # the water corners lie exactly on the courtyard edge, then one of the two cuts got lost;
        # moving the water 1 cm north while cutting makes its edges cross the building edge cleanly
        water.location.y += 0.01
        bpy.context.view_layer.update()
        bpy.ops.mesh.knife_project(cut_through=True)  # water lies in the same plane, so cut through
        bpy.ops.object.mode_set(mode="OBJECT")
        water.location.y -= 0.01
        print("knife project: building edges", before, "->", len(building.data.edges),
              "faces", len(building.data.polygons), flush=True)
        bpy.ops.object.select_all(action="DESELECT")
        bpy.context.view_layer.objects.active = building
        building.select_set(True)
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="DESELECT")
    bpy.app.timers.register(finish, first_interval=1.5)
    return None


def finish():
    window, area, region = find_view3d()
    with bpy.context.temp_override(window=window, area=area, region=region):
        bpy.ops.object.mode_set(mode="OBJECT")
        bpy.ops.object.mode_set(mode="EDIT")  # edit mode so the knife edges are visible
        bpy.ops.screen.screenshot(filepath=str(A2 / "a2_blender_screenshot.png"))
    bpy.data.objects["water"].hide_set(True)  # eye icon off, to see the knife edges
    bpy.app.timers.register(finish2, first_interval=1.0)
    return None


def finish2():
    window, area, region = find_view3d()
    with bpy.context.temp_override(window=window, area=area, region=region):
        bpy.ops.screen.screenshot(filepath=str(A2 / "a2_blender_knife_edges.png"))
        bpy.ops.object.mode_set(mode="OBJECT")
    bpy.data.objects["water"].hide_set(False)
    bpy.ops.wm.save_as_mainfile(filepath=str(A2 / "a2_plot.blend"))
    print("saved a2_plot.blend", flush=True)
    bpy.ops.wm.quit_blender()
    return None


# in the GUI the script runs before the window exists, so wait a moment first
def start():
    for o in list(bpy.data.objects):  # empty scene (default cube, camera, light)
        bpy.data.objects.remove(o)
    main()
    return None


if bpy.app.background:
    start()
else:
    bpy.app.timers.register(start, first_interval=1.5)
