"""A1: AHN DSM -> 16-bit grayscale PNG heightmap (what the guide does in TerreSculptor).

TerreSculptor only runs on Windows, so the same steps are done here with rasterio:
fill the no-data holes, resample to an Unreal/Twinmotion friendly size (4033 x 2017,
the same numbers the guide uses), stretch the heights to 0-65535 and write a 16-bit PNG.
The real extent and height range are written next to it, because Twinmotion asks for
the size and the amplitude when you import a landscape.
"""
import json
import sys
from pathlib import Path

import numpy as np
import rasterio
import rasterio.windows
import rasterio.coords
from rasterio.enums import Resampling
from rasterio.fill import fillnodata
from PIL import Image

HERE = Path(__file__).resolve().parent.parent / "a1"
# python a1_heightmap.py dsm   -> surface model, the heightmap the guide makes
# python a1_heightmap.py dtm   -> bare ground, better as a base under the 3D BAG buildings
SURFACE = sys.argv[1] if len(sys.argv) > 1 else "dsm"
SRC = HERE / "ahn" / f"{SURFACE}_1m.tif"
OUT_PNG = HERE / f"terrain_{SURFACE}_heightmap_16bit.png"
OUT_META = HERE / f"terrain_{SURFACE}_heightmap_info.json"
WIDTH, HEIGHT = 4033, 2017

with rasterio.open(SRC) as src:
    dsm = src.read(1).astype("float32")
    nodata = src.nodata
    bounds = src.bounds
    valid = dsm != nodata
    print(f"{SURFACE.upper()} {src.width} x {src.height}, valid {valid.mean() * 100:.1f} %")

    # fill holes (mostly water, where the laser gets no return) from the surrounding cells
    filled = fillnodata(dsm, mask=valid.astype("uint8"), max_search_distance=200)
    still_empty = filled == nodata
    if still_empty.any():
        filled[still_empty] = np.median(filled[~still_empty])

    # cut a window of exactly 4033 x 2017 m around the centre, so 1 pixel = 1 m in both
    # directions (Twinmotion only asks for the largest dimension; my first version squeezed
    # 4150 x 2050 m into 4033 x 2017 px, which stretches the terrain by 1.2 % in y)
    cx, cy = (bounds.left + bounds.right) / 2, (bounds.bottom + bounds.top) / 2
    win_bounds = (cx - WIDTH / 2, cy - HEIGHT / 2, cx + WIDTH / 2, cy + HEIGHT / 2)
    profile = src.profile
    with rasterio.io.MemoryFile() as mem:
        profile.update(dtype="float32", nodata=None, count=1)
        with mem.open(**profile) as tmp:
            tmp.write(filled, 1)
            win = rasterio.windows.from_bounds(*win_bounds, transform=tmp.transform)
            small = tmp.read(1, window=win, out_shape=(HEIGHT, WIDTH), resampling=Resampling.bilinear)
    bounds = rasterio.coords.BoundingBox(*win_bounds)

zmin, zmax = float(small.min()), float(small.max())
img16 = np.round((small - zmin) / (zmax - zmin) * 65535).astype("uint16")
Image.fromarray(img16).save(OUT_PNG)

info = {
    "source": f"AHN {SURFACE.upper()} 0.5 m via PDOK WCS ({SURFACE}_05m), requested at 1 m",
    "extent_rd_new": [bounds.left, bounds.bottom, bounds.right, bounds.top],
    "size_m": [bounds.right - bounds.left, bounds.top - bounds.bottom],
    "heightmap_px": [WIDTH, HEIGHT],
    "height_min_m_nap": round(zmin, 2),
    "height_max_m_nap": round(zmax, 2),
    "amplitude_m": round(zmax - zmin, 2),
    "centre_rd_new": [(bounds.left + bounds.right) / 2, (bounds.bottom + bounds.top) / 2],
}
OUT_META.write_text(json.dumps(info, indent=2))
print(json.dumps(info, indent=2))
