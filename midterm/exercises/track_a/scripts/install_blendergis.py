import bpy, addon_utils, sys
zip_path = sys.argv[sys.argv.index("--") + 1]
bpy.ops.preferences.addon_install(filepath=zip_path, overwrite=True)
mods = [m.__name__ for m in addon_utils.modules() if "gis" in m.__name__.lower()]
print("found modules:", mods)
for m in mods:
    bpy.ops.preferences.addon_enable(module=m)
bpy.ops.wm.save_userpref()
print("enabled:", [a for a in bpy.context.preferences.addons.keys() if "gis" in a.lower()])
print("shapefile op:", hasattr(bpy.ops.importgis, "shapefile"))
