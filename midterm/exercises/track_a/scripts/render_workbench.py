"""Render a .blend file with the Workbench engine (headless) for a result screenshot.
  Blender --background file.blend --python render_workbench.py -- out.png color_mode cam_x cam_y cam_z target_x target_y target_z [lens] [light_x light_y light_z]
color_mode: RANDOM (one colour per object), MATERIAL or OBJECT
light: optional light direction (y is up), a higher y gives shorter shadows
"""
import sys
import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
out, mode = args[0], args[1]
cam_loc = Vector(tuple(float(a) for a in args[2:5]))
target = Vector(tuple(float(a) for a in args[5:8]))
lens = float(args[8]) if len(args) > 8 else 35

scene = bpy.context.scene
scene.render.engine = "BLENDER_WORKBENCH"
scene.display.shading.light = "STUDIO"
scene.display.shading.color_type = mode
scene.display.shading.show_cavity = True
scene.display.shading.show_shadows = True
if len(args) > 11:
    scene.display.light_direction = Vector(tuple(float(a) for a in args[9:12])).normalized()
scene.render.resolution_x, scene.render.resolution_y = 1920, 1080
scene.render.film_transparent = False
world = bpy.data.worlds.new("bg") if not scene.world else scene.world
scene.world = world

cam_data = bpy.data.cameras.new("render_cam")
cam_data.lens = lens
cam_data.clip_end = 20000
cam = bpy.data.objects.new("render_cam", cam_data)
scene.collection.objects.link(cam)
cam.location = cam_loc
direction = target - cam_loc
cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
scene.camera = cam

scene.render.filepath = out
bpy.ops.render.render(write_still=True)
print("rendered", out)
