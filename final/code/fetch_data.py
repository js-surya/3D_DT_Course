"""Download open geospatial and weather datasets for the Enschede corridor AOI."""

import json
import os
import urllib.parse
import urllib.request
from pathlib import Path

from config import AOI_RD_NEW, AOI_WGS84, ENDPOINTS

BASE_DIR = Path(__file__).resolve().parents[1]
DATA_DIR = BASE_DIR / "data"
RAW_DIR = DATA_DIR / "raw"
RAW_DIR.mkdir(parents=True, exist_ok=True)


def download_bytes(url: str, timeout: int = 60, data: bytes | None = None) -> bytes:
    req = urllib.request.Request(
        url,
        data=data,
        headers={"User-Agent": "Enschede-3D-Drone-Twin/0.1 (ITC Course Project)"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def fetch_open_meteo() -> None:
    print("Fetching Open-Meteo live wind & weather...")
    raw = download_bytes(ENDPOINTS["open_meteo"])
    parsed = json.loads(raw.decode("utf-8"))
    out_path = DATA_DIR / "sample_weather.json"
    out_path.write_text(json.dumps(parsed, indent=2), encoding="utf-8")
    print(f"  Saved {out_path}")


def fetch_pdok_bag(max_pages: int = 45) -> None:
    out_path = RAW_DIR / "bag_pand_aoi.geojson"
    print("Fetching PDOK BAG buildings (OGC API v2)...")
    bbox = f"{AOI_WGS84['min_lon']},{AOI_WGS84['min_lat']},{AOI_WGS84['max_lon']},{AOI_WGS84['max_lat']}"
    url = f"{ENDPOINTS['pdok_bag_pand']}?bbox={bbox}&limit=1000&f=json"
    all_features = []
    page = 0
    while url and page < max_pages:
        page += 1
        data = json.loads(download_bytes(url, timeout=60).decode("utf-8"))
        feats = data.get("features", [])
        all_features.extend(feats)
        next_link = next((lnk["href"] for lnk in data.get("links", []) if lnk.get("rel") == "next"), None)
        print(f"  Page {page}: +{len(feats)} features (total {len(all_features)})")
        url = next_link
        if not feats:
            break

    fc = {"type": "FeatureCollection", "features": all_features}
    out_path.write_text(json.dumps(fc), encoding="utf-8")
    print(f"  Saved {out_path} ({len(all_features)} buildings)")


def fetch_3dbag_wfs(batch_size: int = 5000, max_batches: int = 12) -> None:
    print("Fetching 3DBAG LoD2.2 roof heights (WFS)...")
    bbox = f"{AOI_RD_NEW['min_x']},{AOI_RD_NEW['min_y']},{AOI_RD_NEW['max_x']},{AOI_RD_NEW['max_y']},EPSG:28992"
    all_features = []
    for batch in range(max_batches):
        params = urllib.parse.urlencode({
            "service": "WFS",
            "version": "2.0.0",
            "request": "GetFeature",
            "typeNames": "BAG3D:lod22",
            "outputFormat": "application/json",
            "srsName": "EPSG:4326",
            "bbox": bbox,
            "count": batch_size,
            "startIndex": batch * batch_size,
        })
        url = f"{ENDPOINTS['3dbag_wfs']}?{params}"
        parsed = json.loads(download_bytes(url, timeout=120).decode("utf-8"))
        feats = parsed.get("features", [])
        all_features.extend(feats)
        print(f"  Batch {batch + 1}: +{len(feats)} features (total {len(all_features)})")
        if len(feats) < batch_size:
            break

    out_path = RAW_DIR / "3dbag_lod22_aoi.geojson"
    out_path.write_text(json.dumps({"type": "FeatureCollection", "features": all_features}), encoding="utf-8")
    print(f"  Saved {out_path} ({len(all_features)} features)")


def fetch_pdok_bgt(collection_key: str, out_name: str, max_pages: int = 8) -> None:
    print(f"Fetching PDOK BGT ({collection_key})...")
    bbox = f"{AOI_WGS84['min_lon']},{AOI_WGS84['min_lat']},{AOI_WGS84['max_lon']},{AOI_WGS84['max_lat']}"
    url = f"{ENDPOINTS[collection_key]}?bbox={bbox}&limit=1000&f=json"
    all_features = []
    page = 0
    while url and page < max_pages:
        page += 1
        data = json.loads(download_bytes(url, timeout=60).decode("utf-8"))
        feats = data.get("features", [])
        all_features.extend(feats)
        next_link = next((lnk["href"] for lnk in data.get("links", []) if lnk.get("rel") == "next"), None)
        print(f"  Page {page}: +{len(feats)} features (total {len(all_features)})")
        url = next_link
        if not feats:
            break
    out_path = RAW_DIR / out_name
    out_path.write_text(json.dumps({"type": "FeatureCollection", "features": all_features}), encoding="utf-8")
    print(f"  Saved {out_path} ({len(all_features)} features)")


def fetch_ahn_wcs() -> None:
    # Request 2.0m resolution subset so the AOI fits comfortably inside PDOK WCS single-request limits
    for cov in ["dtm_05m", "dsm_05m"]:
        out_path = RAW_DIR / f"ahn_{cov}.tif"
        if out_path.exists() and out_path.stat().st_size > 1_000_000:
            print(f"Skipping AHN {cov}: already exists ({out_path.stat().st_size / 1024 / 1024:.2f} MB)")
            continue
        print(f"Fetching AHN {cov} via PDOK WCS (2.0 m grid for AOI)...")
        params = urllib.parse.urlencode({
            "SERVICE": "WCS",
            "VERSION": "1.0.0",
            "REQUEST": "GetCoverage",
            "COVERAGE": cov,
            "CRS": "EPSG:28992",
            "BBOX": f"{AOI_RD_NEW['min_x']},{AOI_RD_NEW['min_y']},{AOI_RD_NEW['max_x']},{AOI_RD_NEW['max_y']}",
            "WIDTH": 2650,
            "HEIGHT": 2150,
            "FORMAT": "GeoTIFF",
        })
        url = f"{ENDPOINTS['pdok_ahn_wcs']}?{params}"
        raw = download_bytes(url, timeout=120)
        if raw[:4] in (b"II*\x00", b"MM\x00*"):
            out_path.write_bytes(raw)
            print(f"  Saved {out_path} ({len(raw) / 1024 / 1024:.2f} MB)")
        else:
            print(f"  Warning: unexpected WCS response for {cov}: {raw[:200]!r}")


def fetch_osm_overpass() -> None:
    print("Fetching OpenStreetMap roads and sensitive POIs via Overpass...")
    s, w, n, e = AOI_WGS84["min_lat"], AOI_WGS84["min_lon"], AOI_WGS84["max_lat"], AOI_WGS84["max_lon"]
    query = f"""
    [out:json][timeout:60];
    (
      way["highway"~"motorway|trunk|primary|secondary|tertiary|residential|unclassified"]({s},{w},{n},{e});
      way["railway"~"rail|light_rail"]({s},{w},{n},{e});
      nwr["amenity"~"school|hospital|kindergarten|university"]({s},{w},{n},{e});
      way["leisure"="park"]({s},{w},{n},{e});
      way["waterway"]({s},{w},{n},{e});
    );
    out body;
    >;
    out skel qt;
    """
    body = urllib.parse.urlencode({"data": query}).encode("utf-8")
    mirrors = [
        ENDPOINTS["overpass"],
        "https://overpass.private.coffee/api/interpreter",
        "https://lz4.overpass-api.de/api/interpreter",
    ]
    last_err = None
    for mirror in mirrors:
        try:
            raw = download_bytes(mirror, timeout=90, data=body)
            parsed = json.loads(raw.decode("utf-8"))
            out_path = RAW_DIR / "osm_corridor.json"
            out_path.write_bytes(raw)
            print(f"  Saved {out_path} ({len(parsed.get('elements', []))} OSM elements) from {mirror}")
            return
        except Exception as exc:
            print(f"  Mirror {mirror} failed: {exc}")
            last_err = exc
    raise RuntimeError(f"All Overpass mirrors failed: {last_err}")


def main() -> None:
    tasks = [
        ("Open-Meteo", fetch_open_meteo),
        ("PDOK BAG", fetch_pdok_bag),
        ("PDOK BGT Water", lambda: fetch_pdok_bgt("pdok_bgt_water", "bgt_water.geojson", 6)),
        ("PDOK BGT Green", lambda: fetch_pdok_bgt("pdok_bgt_green", "bgt_green.geojson", 8)),
        ("3DBAG WFS", fetch_3dbag_wfs),
        ("AHN WCS", fetch_ahn_wcs),
        ("OSM Overpass", fetch_osm_overpass),
    ]
    for name, fn in tasks:
        try:
            fn()
        except Exception as exc:
            print(f"  [ERROR] {name}: {exc}")


if __name__ == "__main__":
    main()
