"""Shared helpers: project paths, service URLs, cached downloads, GeoPackage I/O."""
from __future__ import annotations

import json
import time
from datetime import date
from pathlib import Path

import geopandas as gpd
import requests

PROJECT = Path(__file__).resolve().parent.parent
RAW = PROJECT / "data" / "raw"
PROCESSED = PROJECT / "data" / "processed"
OUTPUTS = PROJECT / "outputs"
for _d in (RAW, PROCESSED, OUTPUTS):
    _d.mkdir(parents=True, exist_ok=True)

CRS_RD = "EPSG:28992"          # RD New, metres
CRS_WGS = "EPSG:4326"

MANIFEST = PROJECT / "area_manifest.json"
GPKG = PROCESSED / "twin_twekkelerveld.gpkg"

CBS_ITEMS = "https://api.pdok.nl/cbs/wijken-en-buurten-2024/ogc/v1/collections/buurten/items"
BAG_WFS = "https://service.pdok.nl/lv/bag/wfs/v2_0"
BAG3D_WFS = "https://data.3dbag.nl/api/BAG3D/wfs"
AHN_WCS = "https://service.pdok.nl/rws/actueel-hoogtebestand-nederland/wcs/v1_0"

HEADERS = {"User-Agent": "twin-course-exercise/1.0 (student exercise)"}


def load_manifest() -> dict:
    if not MANIFEST.exists():
        raise FileNotFoundError(
            f"{MANIFEST} not found. Run 01_area.py first.")
    return json.loads(MANIFEST.read_text(encoding="utf-8"))


def save_manifest(m: dict) -> None:
    MANIFEST.write_text(json.dumps(m, indent=2, ensure_ascii=False),
                        encoding="utf-8")


def record_source(manifest: dict, key: str, **info) -> None:
    manifest.setdefault("sources", {})
    info.setdefault("retrieved", date.today().isoformat())
    manifest["sources"][key] = info


_FETCHED: dict = {}             # cache file name -> date of the download


def note_download(path: Path, now: bool = False) -> None:
    day = date.today() if now else date.fromtimestamp(path.stat().st_mtime)
    _FETCHED[path.stem] = day.isoformat()


def fetched_on(*prefixes: str) -> str:
    """Download date of the cached files whose names start with one of the prefixes (the oldest)."""
    days = [d for name, d in _FETCHED.items() if name.startswith(prefixes)]
    return min(days) if days else date.today().isoformat()


def folder_fetched_on(folder: Path, before: set) -> str:
    """For a cache kept by another library (OSMnx): today if this run added files, else the newest file."""
    files = set(folder.glob("*.json"))
    if not files or files - before:
        return date.today().isoformat()
    return date.fromtimestamp(max(p.stat().st_mtime for p in files)).isoformat()


def get_json(url: str, params: dict | None = None, cache_name: str | None = None,
             timeout: int = 120) -> dict:
    """GET a JSON document, cached as data/raw/<cache_name>.json."""
    cache = RAW / f"{cache_name}.json" if cache_name else None
    if cache and cache.exists():
        note_download(cache)
        return json.loads(cache.read_text(encoding="utf-8"))
    r = requests.get(url, params=params, headers=HEADERS, timeout=timeout)
    if r.status_code != 200:
        raise RuntimeError(f"HTTP {r.status_code} for {r.url}\n{r.text[:500]}")
    if "json" not in r.headers.get("Content-Type", "") and not r.text.lstrip().startswith("{"):
        raise RuntimeError(f"Expected JSON but got:\n{r.text[:500]}")
    data = r.json()
    if cache:
        cache.write_text(json.dumps(data), encoding="utf-8")
        note_download(cache, now=True)
    return data


def features_to_gdf(fc: dict, crs: str) -> gpd.GeoDataFrame:
    feats = fc.get("features", [])
    if not feats:
        return gpd.GeoDataFrame(geometry=[], crs=crs)
    return gpd.GeoDataFrame.from_features(feats, crs=crs)


def wfs_get_all(base_url: str, typename: str, bbox: tuple, cache_name: str,
                page_size: int = 1000, crs_label: str = "urn:ogc:def:crs:EPSG::28992",
                extra: dict | None = None) -> gpd.GeoDataFrame:
    """All features of a WFS layer inside bbox (EPSG:28992), page by page.
    The cache file name contains the bbox."""
    minx, miny, maxx, maxy = bbox
    cache = RAW / f"{cache_name}_{int(minx)}_{int(miny)}_{int(maxx)}_{int(maxy)}.json"
    if cache.exists():
        note_download(cache)
        return features_to_gdf(json.loads(cache.read_text(encoding="utf-8")), CRS_RD)

    all_feats: list = []
    start = 0
    while True:
        params = {
            "service": "WFS", "version": "2.0.0", "request": "GetFeature",
            "typeName": typename, "outputFormat": "json",
            "srsName": crs_label,
            "bbox": f"{minx},{miny},{maxx},{maxy},{crs_label}",
            "count": page_size, "startIndex": start,
        }
        if extra:
            params.update(extra)
        page = get_json(base_url, params=params)
        feats = page.get("features", [])
        all_feats.extend(feats)
        print(f"  {typename}: page starting at {start} -> {len(feats)} features")
        if len(feats) < page_size:
            break
        start += page_size
        time.sleep(0.5)
    fc = {"type": "FeatureCollection", "features": all_feats}
    cache.write_text(json.dumps(fc), encoding="utf-8")
    note_download(cache, now=True)
    return features_to_gdf(fc, CRS_RD)


def wcs_tile(coverage: str, xmin: float, ymin: float, xmax: float, ymax: float,
             out_path: Path) -> Path:
    """One AHN GeoTIFF tile from the PDOK WCS 2.0.1 (axes x and y, EPSG:28992)."""
    if out_path.exists():
        note_download(out_path)
        return out_path
    params = [
        ("service", "WCS"), ("version", "2.0.1"), ("request", "GetCoverage"),
        ("CoverageId", coverage), ("format", "image/tiff"),
        ("subset", f"x({xmin},{xmax})"), ("subset", f"y({ymin},{ymax})"),
    ]
    r = requests.get(AHN_WCS, params=params, headers=HEADERS, timeout=300)
    ctype = r.headers.get("Content-Type", "")
    if r.status_code != 200 or "tiff" not in ctype:
        raise RuntimeError(
            f"WCS request failed (HTTP {r.status_code}, {ctype}):\n{r.text[:800]}")
    out_path.write_bytes(r.content)
    note_download(out_path, now=True)
    return out_path


def write_layer(gdf: gpd.GeoDataFrame, layer: str) -> None:
    gdf.to_file(GPKG, layer=layer, driver="GPKG")
    print(f"  wrote layer '{layer}' ({len(gdf)} rows) -> {GPKG.name}")


def read_layer(layer: str) -> gpd.GeoDataFrame:
    return gpd.read_file(GPKG, layer=layer)


def require_columns(df, columns, source: str) -> None:
    """Stop with a clear message if a service renamed or dropped attributes."""
    missing = [c for c in columns if c not in df.columns]
    if missing:
        raise SystemExit(
            f"{source}: expected columns not found: {missing}\n"
            f"columns actually returned: {sorted(df.columns)}\n"
            "The service may have changed its attribute names; adjust the script.")


def strip_bag_prefix(ident: str) -> str:
    """'NL.IMBAG.Pand.0153100000255986' -> '0153100000255986'"""
    # TODO 2: return only the part after the last dot
    return str(ident).split(".")[-1]
