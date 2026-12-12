"""Step 4: tree canopy from AHN (DSM minus gap-filled DTM, buildings masked) and canopy around each building."""
import math

import numpy as np
import rasterio
from rasterio.features import geometry_mask, rasterize
from rasterio.fill import fillnodata
from rasterio.merge import merge
from rasterio.windows import Window, from_bounds
from rasterio.windows import transform as window_transform

import twin_utils as tu

m = tu.load_manifest()
A = m["assumptions"]
boundary = tu.read_layer("boundary")
b = tu.read_layer("buildings")
bbox = tuple(m["area"]["bbox_rd"])

# 1. DSM and DTM: QGIS export (route A) or 500 m tiles from the WCS (route B)
TILE = 500
minx = math.floor(bbox[0] / TILE) * TILE
miny = math.floor(bbox[1] / TILE) * TILE
maxx = math.ceil(bbox[2] / TILE) * TILE
maxy = math.ceil(bbox[3] / TILE) * TILE
tiles_dir = tu.RAW / "ahn"
tiles_dir.mkdir(exist_ok=True)


def load_coverage(coverage: str):
    """(array, transform, profile) for dsm_05m or dtm_05m."""
    manual = tiles_dir / f"{coverage}_manual.tif"
    if manual.exists():
        print(f"  {coverage}: using QGIS export {manual.name}")
        tu.note_download(manual)
        with rasterio.open(manual) as src:
            return src.read(1).astype("float32"), src.transform, src.profile
    paths = []
    for x in range(int(minx), int(maxx), TILE):
        for y in range(int(miny), int(maxy), TILE):
            out = tiles_dir / f"{coverage}_{x}_{y}.tif"
            paths.append(tu.wcs_tile(coverage, x, y, x + TILE, y + TILE, out))
    print(f"  {coverage}: {len(paths)} tiles of 500 m")
    srcs = [rasterio.open(p) for p in paths]
    arr, transform = merge(srcs, nodata=np.nan)    # PDOK no-data is 3.4e38; without this the mosaic is zeros
    profile = srcs[0].profile
    for s in srcs:
        s.close()
    return arr[0].astype("float32"), transform, profile


dsm, transform, profile = load_coverage("dsm_05m")
dtm, dtm_transform, _ = load_coverage("dtm_05m")
if dtm.shape != dsm.shape or dtm_transform != transform:
    raise SystemExit("DSM and DTM do not line up: export both from QGIS with the SAME "
                     "extent and resolution, or delete data/raw/ahn and re-download.")

for arr in (dsm, dtm):
    arr[~np.isfinite(arr) | (arr < -10) | (arr > 400)] = np.nan   # remaining no-data codes

if np.isfinite(dsm).mean() < 0.5 or np.nanmedian(dsm) <= 0:
    raise SystemExit("The AHN surface model is empty or zero; check the tiles in data/raw/ahn.")
print(f"  DSM valid in {100 * np.isfinite(dsm).mean():.0f}% of cells (median {np.nanmedian(dsm):.1f} m NAP); "
      f"DTM valid in {100 * np.isfinite(dtm).mean():.0f}% (holes under buildings and dense crowns)")

# 2. Fill the DTM holes, up to 20 m (40 cells) from a ground point
NODATA = -9999.0
dtm_filled = fillnodata(np.where(np.isfinite(dtm), dtm, NODATA).astype("float32"),
                        mask=np.isfinite(dtm).astype("uint8"), max_search_distance=40)
dtm_filled[dtm_filled == NODATA] = np.nan

# 3. Canopy: height above ground >= threshold, all BAG buildings of the box masked (1 m buffer)
all_pand = tu.wfs_get_all(tu.BAG_WFS, "bag:pand", bbox, cache_name="bag_pand")
chm = dsm - dtm_filled
shape = chm.shape
building_mask = rasterize(
    [(geom, 1) for geom in all_pand.geometry.buffer(1.0)],
    out_shape=shape, transform=transform, fill=0, dtype="uint8").astype(bool)
# TODO: canopy = chm at or above the threshold (manifest), not a building, chm finite
canopy = (chm >= A["tree_height_threshold_m"]) & ~building_mask & np.isfinite(chm)

profile.update(driver="GTiff", dtype="float32", count=1, nodata=NODATA, compress="lzw",
               height=shape[0], width=shape[1], transform=transform, crs=tu.CRS_RD)
with rasterio.open(tu.PROCESSED / "chm_05m.tif", "w", **profile) as dst:
    dst.write(np.where(np.isfinite(chm), chm, NODATA).astype("float32"), 1)
profile.update(dtype="uint8", nodata=255)
with rasterio.open(tu.PROCESSED / "canopy_mask_05m.tif", "w", **profile) as dst:
    dst.write(canopy.astype("uint8"), 1)

# 4. Canopy cover of the neighbourhood and within 25 m of each building
cell_m2 = abs(transform.a * transform.e)
inside = geometry_mask([boundary.geometry.iloc[0]], out_shape=shape,
                       transform=transform, invert=True)
canopy_pct = 100 * canopy[inside].sum() / inside.sum()
print(f"  tree canopy cover of the neighbourhood: {canopy_pct:.1f}% "
      f"({canopy[inside].sum() * cell_m2 / 1e4:.1f} ha of {inside.sum() * cell_m2 / 1e4:.1f} ha)")


def canopy_area_around(geom, radius: float) -> float:
    """Canopy area (m2) within radius of a footprint, computed on a small raster window."""
    ring = geom.buffer(radius)
    w = from_bounds(*ring.bounds, transform=transform)
    r0, c0 = max(int(w.row_off), 0), max(int(w.col_off), 0)
    r1 = min(int(math.ceil(w.row_off + w.height)), shape[0])
    c1 = min(int(math.ceil(w.col_off + w.width)), shape[1])
    if r1 <= r0 or c1 <= c0:
        return float("nan")
    sub = canopy[r0:r1, c0:c1]
    sub_tr = window_transform(Window(c0, r0, c1 - c0, r1 - r0), transform)
    mask = geometry_mask([ring], out_shape=sub.shape, transform=sub_tr, invert=True)
    return float(sub[mask].sum() * cell_m2)


r = A["canopy_buffer_m"]
b["canopy_m2_25m"] = [canopy_area_around(g, r) for g in b.geometry]
b["canopy_m2_25m"] = b["canopy_m2_25m"].round(0)
ring_area = b.geometry.buffer(r).area - b.geometry.area        # ring without the house
b["canopy_pct_25m"] = (100 * b["canopy_m2_25m"] / ring_area).round(0)
print(f"  canopy within 25 m of a building: median {b['canopy_pct_25m'].median():.0f}%, "
      f"lowest quarter below {b['canopy_pct_25m'].quantile(0.25):.0f}%")

tu.write_layer(b, "buildings")
m["ecology"] = {"canopy_cover_pct_neighbourhood": round(float(canopy_pct), 1),
                "method": "AHN DSM minus gap-filled DTM >= threshold, all BAG buildings masked",
                "class": "modelled"}
tu.record_source(m, "ahn", url=tu.AHN_WCS, provider="Rijkswaterstaat via PDOK",
                 licence="record from dataset page", provenance="measured",
                 retrieved=tu.fetched_on("dsm_05m", "dtm_05m"))
tu.save_manifest(m)
