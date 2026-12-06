"""Build lightweight JSON assets for the Vercel CesiumJS interactive prototype."""

import heapq
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image

from config import AOI_RD_NEW, HUBS

BASE_DIR = Path(__file__).resolve().parents[1]
RAW_DIR = BASE_DIR / "data" / "raw"
DATA_DIR = BASE_DIR / "data"
OUT_DIR = Path(__file__).resolve().parent / "frontend" / "data"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def rd_to_wgs84(x: float, y: float) -> tuple[float, float]:
    """Convert Dutch RD New (EPSG:28992) coordinates to WGS84 (lon, lat)."""
    dx = (x - 155000.0) * 1e-5
    dy = (y - 463000.0) * 1e-5
    lat = (
        52.15517440
        + (3235.65389 * dy + -32.58297 * dx**2 + -0.24750 * dy**2
           + -0.84978 * dx**2 * dy + -0.06550 * dy**3 + -0.01709 * dx**2 * dy**2
           + -0.00738 * dx + 0.00530 * dx**4 + -0.00039 * dx**2 * dy**3
           + 0.00033 * dx**4 * dy + -0.00012 * dx * dy) / 3600.0
    )
    lon = (
        5.38720621
        + (5260.52916 * dx + 105.94684 * dx * dy + 2.45656 * dx * dy**2
           + -0.81885 * dx**3 + 0.05594 * dx * dy**3 + -0.05607 * dx**3 * dy
           + 0.01199 * dy + -0.00256 * dx**3 * dy**2 + 0.00128 * dx * dy**4
           + 0.00022 * dy**2 + -0.00022 * dx**2 + 0.00026 * dx**5) / 3600.0
    )
    return round(lon, 6), round(lat, 6)


def wgs84_to_rd(lon: float, lat: float) -> tuple[float, float]:
    """Approximate WGS84 (lon, lat) to RD New (x, y) in meters."""
    dphi = 0.36 * (lat - 52.15517440)
    dlam = 0.36 * (lon - 5.38720621)
    x = (
        155000.0
        + 190094.945 * dlam
        - 11832.228 * dphi * dlam
        - 114.221 * dphi**2 * dlam
        - 32.391 * dlam**3
        - 0.705 * dphi
        - 2.340 * dphi**3 * dlam
        - 0.608 * dphi * dlam**3
        - 0.008 * dlam**2
        + 0.148 * dphi**2 * dlam**3
    )
    y = (
        463000.0
        + 309056.544 * dphi
        + 3638.893 * dlam**2
        + 73.077 * dphi**2
        - 157.984 * dphi * dlam**2
        + 59.788 * dphi**3
        + 0.433 * dlam
        - 6.439 * dphi**2 * dlam**2
        - 0.032 * dphi * dlam
        + 0.092 * dlam**4
        - 0.054 * dphi * dlam**4
    )
    return x, y


def haversine_m(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def build_grid_and_buildings() -> None:
    print("Reading AHN DTM/DSM rasters...")
    dtm = np.array(Image.open(RAW_DIR / "ahn_dtm_05m.tif"), dtype=np.float32)
    dsm = np.array(Image.open(RAW_DIR / "ahn_dsm_05m.tif"), dtype=np.float32)

    valid = (dtm < 1000.0) & (dsm < 1000.0) & (dtm > -50.0) & (dsm > -50.0)
    chm = np.where(valid, np.clip(dsm - dtm, 0.0, 120.0), 0.0)
    dtm_clean = np.where(valid, dtm, 35.0)

    # Downsample 2150 x 2650 (2 m cells) by 25x25 -> 86 rows x 106 cols (50 m cells)
    block = 25
    rows = dtm.shape[0] // block  # 86
    cols = dtm.shape[1] // block  # 106

    max_obs = chm[: rows * block, : cols * block].reshape(rows, block, cols, block).max(axis=(1, 3))
    ground = dtm_clean[: rows * block, : cols * block].reshape(rows, block, cols, block).mean(axis=(1, 3))

    # Flip north->south row 0 to south->north or keep row 0 = north (standard image order)
    # Keep row 0 = north (y = max_y - (r + 0.5) * 50)
    building_counts = np.zeros((rows, cols), dtype=np.int32)
    tall_map: dict[str, dict] = {}

    print("Processing 3DBAG LoD2.2 buildings...")
    with open(RAW_DIR / "3dbag_lod22_aoi.geojson", encoding="utf-8") as f:
        bag3d = json.load(f)

    x_min, x_max = AOI_RD_NEW["min_x"], AOI_RD_NEW["max_x"]
    y_min, y_max = AOI_RD_NEW["min_y"], AOI_RD_NEW["max_y"]

    def outer_ring(geom_dict: dict) -> list[list[float]]:
        gtype = geom_dict.get("type")
        coords = geom_dict.get("coordinates") or []
        if gtype == "Polygon" and coords:
            return coords[0]
        if gtype == "MultiPolygon" and coords and coords[0]:
            return coords[0][0]
        return []

    for feat in bag3d["features"]:
        props = feat.get("properties") or {}
        geom = feat.get("geometry")
        if not geom:
            continue
        ring = outer_ring(geom)
        if not ring:
            continue

        xs, ys = [], []
        lon_sum, lat_sum = 0.0, 0.0
        for pt in ring:
            plon, plat = pt[0], pt[1]
            lon_sum += plon
            lat_sum += plat
            px, py = wgs84_to_rd(plon, plat)
            xs.append(px)
            ys.append(py)

        c_lon = lon_sum / len(ring)
        c_lat = lat_sum / len(ring)
        h_max = props.get("b3_h_max")
        h_gnd = props.get("b3_h_maaiveld")
        h_agl = float(h_max - h_gnd) if (h_max is not None and h_gnd is not None) else 8.0
        h_agl = max(0.0, min(h_agl, 120.0))

        c0 = max(0, min(cols - 1, int((min(xs) - x_min) / 50.0)))
        c1 = max(0, min(cols - 1, int((max(xs) - x_min) / 50.0)))
        r0 = max(0, min(rows - 1, int((y_max - max(ys)) / 50.0)))
        r1 = max(0, min(rows - 1, int((y_max - min(ys)) / 50.0)))
        if min(xs) <= x_max and max(xs) >= x_min and min(ys) <= y_max and max(ys) >= y_min:
            for rr in range(r0, r1 + 1):
                for cc in range(c0, c1 + 1):
                    building_counts[rr, cc] += 1
                    if h_agl > max_obs[rr, cc]:
                        max_obs[rr, cc] = h_agl

        pid = props.get("identificatie")
        if pid and h_agl >= 22.0:
            prev = tall_map.get(pid)
            if prev is None or h_agl > prev["height_m"]:
                tall_map[pid] = {
                    "id": pid,
                    "lon": round(c_lon, 6),
                    "lat": round(c_lat, 6),
                    "height_m": round(h_agl, 1),
                    "ground_m": round(float(h_gnd or 35.0), 1),
                }

    # Build SORA ground-risk grid from building density + OSM sensitive sites/parks/water
    print("Computing SORA ground-risk surface from 3DBAG density and OSM...")
    with open(RAW_DIR / "osm_corridor.json", encoding="utf-8") as f:
        osm = json.load(f)

    nodes = {el["id"]: (el["lon"], el["lat"]) for el in osm["elements"] if el["type"] == "node"}

    risk = np.clip(1.0 + building_counts * 0.45, 1.0, 7.5)
    sensitive_zones = []

    def mark_cells(lon: float, lat: float, radius_m: float, value: float, mode: str) -> None:
        cx, cy = wgs84_to_rd(lon, lat)
        cr = int((y_max - cy) / 50.0)
        cc = int((cx - x_min) / 50.0)
        rad_cells = int(math.ceil(radius_m / 50.0))
        for dr in range(-rad_cells, rad_cells + 1):
            for dc in range(-rad_cells, rad_cells + 1):
                rr, cc2 = cr + dr, cc + dc
                if 0 <= rr < rows and 0 <= cc2 < cols:
                    dist = math.hypot(dr * 50.0, dc * 50.0)
                    if dist <= radius_m:
                        if mode == "max":
                            risk[rr, cc2] = max(risk[rr, cc2], value)
                        elif mode == "min":
                            risk[rr, cc2] = min(risk[rr, cc2], value)

    for el in osm["elements"]:
        tags = el.get("tags") or {}
        amenity = tags.get("amenity")
        leisure = tags.get("leisure")
        waterway = tags.get("waterway")

        # Determine center coordinate
        if el["type"] == "node":
            clon, clat = el["lon"], el["lat"]
        elif el["type"] == "way" and el.get("nodes"):
            pts = [nodes[nid] for nid in el["nodes"] if nid in nodes]
            if not pts:
                continue
            clon = sum(p[0] for p in pts) / len(pts)
            clat = sum(p[1] for p in pts) / len(pts)
        else:
            continue

        if amenity in ("school", "kindergarten", "hospital"):
            score = 10.0 if amenity in ("school", "kindergarten") else 9.0
            mark_cells(clon, clat, 110.0, score, "max")
            sensitive_zones.append({
                "name": tags.get("name", amenity.title()),
                "category": amenity,
                "lon": round(clon, 6),
                "lat": round(clat, 6),
            })
        elif amenity == "university":
            mark_cells(clon, clat, 120.0, 5.5, "max")
        elif tags.get("highway") in ("motorway", "trunk", "primary", "secondary") and el["type"] == "way":
            road_risk = 7.2 if tags.get("highway") in ("motorway", "trunk") else 5.8
            pts = [nodes[nid] for nid in el["nodes"] if nid in nodes]
            for plon, plat in pts:
                mark_cells(plon, plat, 35.0, road_risk, "max")
        elif leisure == "park" and el["type"] == "way":
            pts = [nodes[nid] for nid in el["nodes"] if nid in nodes]
            for plon, plat in pts[::2]:
                mark_cells(plon, plat, 60.0, 1.5, "min")
        elif waterway and el["type"] == "way":
            pts = [nodes[nid] for nid in el["nodes"] if nid in nodes]
            for plon, plat in pts:
                mark_cells(plon, plat, 45.0, 1.0, "min")

    sw_lon, sw_lat = rd_to_wgs84(x_min, y_min)
    ne_lon, ne_lat = rd_to_wgs84(x_max, y_max)

    grid_payload = {
        "rows": rows,
        "cols": cols,
        "cell_m": 50.0,
        "rd_bounds": AOI_RD_NEW,
        "wgs84_bounds": {
            "min_lon": sw_lon,
            "min_lat": sw_lat,
            "max_lon": ne_lon,
            "max_lat": ne_lat,
        },
        "ground_m": np.round(ground, 1).flatten().tolist(),
        "max_obs_m": np.round(max_obs, 1).flatten().tolist(),
        "risk": np.round(risk, 2).flatten().tolist(),
    }
    (OUT_DIR / "corridor_grid.json").write_text(json.dumps(grid_payload), encoding="utf-8")

    tall_list = sorted(tall_map.values(), key=lambda x: -x["height_m"])[:120]
    (OUT_DIR / "tall_buildings.json").write_text(json.dumps(tall_list, indent=2), encoding="utf-8")

    (OUT_DIR / "sensitive_zones.json").write_text(json.dumps(sensitive_zones, indent=2), encoding="utf-8")

    print(f"  corridor_grid.json: {rows}x{cols} cells")
    print(f"  tall_buildings.json: {len(tall_list)} towers >= 22 m")
    print(f"  sensitive_zones.json: {len(sensitive_zones)} schools/hospitals")

    # Build OSM road baseline route (UT -> MST) via Dijkstra
    print("Computing OSM ambulance baseline route...")
    adj: dict[int, list[tuple[int, float]]] = {}
    road_nodes: dict[int, tuple[float, float]] = {}
    for el in osm["elements"]:
        if el["type"] == "way" and "highway" in (el.get("tags") or {}):
            nds = el.get("nodes", [])
            for i in range(len(nds) - 1):
                u, v = nds[i], nds[i + 1]
                if u in nodes and v in nodes:
                    road_nodes[u] = nodes[u]
                    road_nodes[v] = nodes[v]
                    d = haversine_m(nodes[u][0], nodes[u][1], nodes[v][0], nodes[v][1])
                    adj.setdefault(u, []).append((v, d))
                    adj.setdefault(v, []).append((u, d))

    def nearest_node(lon: float, lat: float) -> int:
        return min(road_nodes.keys(), key=lambda nid: haversine_m(lon, lat, road_nodes[nid][0], road_nodes[nid][1]))

    start_id = nearest_node(HUBS["ut_campus"]["lon"], HUBS["ut_campus"]["lat"])
    end_id = nearest_node(HUBS["mst_hospital"]["lon"], HUBS["mst_hospital"]["lat"])

    dist_map = {start_id: 0.0}
    prev_map: dict[int, int] = {}
    pq = [(0.0, start_id)]
    while pq:
        cur_d, u = heapq.heappop(pq)
        if u == end_id:
            break
        if cur_d > dist_map.get(u, 1e18):
            continue
        for v, w in adj.get(u, []):
            nd = cur_d + w
            if nd < dist_map.get(v, 1e18):
                dist_map[v] = nd
                prev_map[v] = u
                heapq.heappush(pq, (nd, v))

    path_coords = []
    cur = end_id
    while cur in prev_map or cur == start_id:
        lon, lat = road_nodes[cur]
        path_coords.append([round(lon, 6), round(lat, 6)])
        if cur == start_id:
            break
        cur = prev_map[cur]
    path_coords.reverse()

    road_km = round(dist_map.get(end_id, 5500.0) / 1000.0, 2)
    # Urban arterial average speed ~30 km/h + junction/dispatch delay (~2.5 min)
    road_eta_sec = int(round((road_km / 30.0) * 3600 + 150))
    (OUT_DIR / "road_baseline.json").write_text(
        json.dumps({"distance_km": road_km, "eta_seconds": road_eta_sec, "coordinates": path_coords}),
        encoding="utf-8",
    )
    print(f"  road_baseline.json: {road_km} km, {road_eta_sec // 60}m {road_eta_sec % 60}s")

    # Export compact indexed road graph for any-to-any client-side ambulance routing
    node_ids = list(road_nodes.keys())
    id_to_idx = {nid: idx for idx, nid in enumerate(node_ids)}
    compact_nodes = [[round(road_nodes[nid][0], 5), round(road_nodes[nid][1], 5)] for nid in node_ids]
    compact_edges = []
    seen = set()
    for u, nbrs in adj.items():
        ui = id_to_idx[u]
        for v, d in nbrs:
            vi = id_to_idx[v]
            key = (ui, vi) if ui < vi else (vi, ui)
            if key not in seen:
                seen.add(key)
                compact_edges.append([ui, vi, round(d, 1)])
    (OUT_DIR / "road_graph.json").write_text(
        json.dumps({"nodes": compact_nodes, "edges": compact_edges}),
        encoding="utf-8",
    )
    print(f"  road_graph.json: {len(compact_nodes)} nodes, {len(compact_edges)} edges")

    # Copy sample_weather.json to frontend data for offline fallback
    sample_weather = DATA_DIR / "sample_weather.json"
    if sample_weather.exists():
        (OUT_DIR / "sample_weather.json").write_text(sample_weather.read_text(encoding="utf-8"), encoding="utf-8")


if __name__ == "__main__":
    build_grid_and_buildings()
