"""A1 check: put the heightmap under the buildings in Blender to see if they line up.
  Blender --background a1_campus_buildings.blend --python a1_terrain_scene.py
Adds a grid of the terrain size, displaces it with the 16-bit heightmap (strength = amplitude),
gives every building its own random colour and saves a_1_check.blend.
"""
import json
import random
from pathlib import Path

import bpy

ROOT = Path(__file__).resolve().parent.parent / "a1"
info = json.loads((ROOT / "terrain_dtm_heightmap_info.json").read_text())
sx, sy = info["size_m"]

bpy.ops.mesh.primitive_grid_add(x_subdivisions=830, y_subdivisions=410, size=1)
terrain = bpy.context.active_object
terrain.name = "AHN_terrain"
terrain.scale = (sx, sy, 1)
bpy.ops.object.transform_apply(scale=True)

img = bpy.data.images.load(str(ROOT / "terrain_dtm_heightmap_16bit.png"))
img.colorspace_settings.name = "Non-Color"
tex = bpy.data.textures.new("heightmap", type="IMAGE")
tex.image = img
tex.extension = "EXTEND"
mod = terrain.modifiers.new("Displace", "DISPLACE")
mod.texture = tex
mod.texture_coords = "UV"
mod.strength = info["amplitude_m"]
mod.mid_level = 0.0
terrain.location.z = info["height_min_m_nap"] - 30.0  # same z = 0 (NAP 30 m) as the buildings
terrain.color = (0.55, 0.62, 0.5, 1)

random.seed(4)
for o in bpy.data.objects:
    if o.type == "MESH" and o is not terrain:
        o.color = (random.uniform(0.6, 0.95), random.uniform(0.45, 0.8), random.uniform(0.4, 0.75), 1)

bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "a1_check_terrain_buildings.blend"))
print("saved check scene")
