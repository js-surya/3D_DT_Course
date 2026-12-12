"""Open a .blend in the Blender GUI, set up the 3D view and save screenshots, then quit.
  Blender file.blend --python gui_screenshot.py -- out_prefix view_x view_y view_z dist pitch_deg yaw_deg [face_orientation]
Takes <out_prefix>_material.png (Material Preview) and, if asked, <out_prefix>_normals.png (Face Orientation).
"""
import math
import sys

import bpy
from mathutils import Euler

args = sys.argv[sys.argv.index("--") + 1:]
prefix = args[0]
loc = tuple(float(a) for a in args[1:4])
dist, pitch, yaw = float(args[4]), float(args[5]), float(args[6])
normals = len(args) > 7 and args[7] == "1"


def view():
    for window in bpy.context.window_manager.windows:
        for area in window.screen.areas:
            if area.type == "VIEW_3D":
                return window, area, next(r for r in area.regions if r.type == "WINDOW")


def setup():
    window, area, region = view()
    space = area.spaces.active
    space.clip_end = 20000
    space.overlay.show_floor = False
    space.overlay.show_axis_x = space.overlay.show_axis_y = False
    space.shading.type = "MATERIAL"
    r3d = space.region_3d
    r3d.view_perspective = "PERSP"
    r3d.view_location = loc
    r3d.view_distance = dist
    r3d.view_rotation = Euler((math.radians(pitch), 0, math.radians(yaw))).to_quaternion()
    with bpy.context.temp_override(window=window, area=area, region=region):
        bpy.ops.object.select_all(action="DESELECT")
    bpy.app.timers.register(shot1, first_interval=4.0)  # material preview needs time to compile


def shot1():
    window, area, region = view()
    with bpy.context.temp_override(window=window, area=area, region=region):
        bpy.ops.screen.screenshot(filepath=prefix + "_material.png")
    if normals:
        space = area.spaces.active
        space.shading.type = "SOLID"
        space.overlay.show_face_orientation = True
        bpy.app.timers.register(shot2, first_interval=1.5)
    else:
        bpy.app.timers.register(done, first_interval=0.5)


def shot2():
    window, area, region = view()
    with bpy.context.temp_override(window=window, area=area, region=region):
        bpy.ops.screen.screenshot(filepath=prefix + "_normals.png")
    bpy.app.timers.register(done, first_interval=0.5)


def done():
    print("screenshots done", flush=True)
    bpy.ops.wm.quit_blender()


bpy.app.timers.register(setup, first_interval=2.0)
