"""Step 5: straight-line distance from each building to the nearest OSM bus stop and public charging point."""
import geopandas as gpd
import osmnx as ox

import twin_utils as tu

ox.settings.use_cache = True
ox.settings.cache_folder = str(tu.RAW / "osm_cache")
ox.settings.log_console = False

m = tu.load_manifest()
boundary = tu.read_layer("boundary")
b = tu.read_layer("buildings")

search_area = boundary.geometry.buffer(500).to_crs(tu.CRS_WGS).iloc[0]   # 500 m beyond the boundary
osm_cache_before = set((tu.RAW / "osm_cache").glob("*.json"))


def osm_points(tags: dict, name: str) -> gpd.GeoDataFrame:
    """OSM features with these tags, as points in RD New."""
    try:
        feats = ox.features_from_polygon(search_area, tags=tags)
    except Exception as exc:
        print(f"  {name}: nothing returned ({exc})")
        return gpd.GeoDataFrame(geometry=[], crs=tu.CRS_RD)
    feats = feats.reset_index().to_crs(tu.CRS_RD)
    feats["geometry"] = feats.geometry.centroid
    keep = [c for c in ["element", "id", "name", "operator", "capacity", "bus", "highway",
                        "amenity", "public_transport", "geometry"] if c in feats.columns]
    feats = feats[keep]
    print(f"  {name}: {len(feats)} features from OSM")
    return feats


# TODO: fill in the OSM tag values (https://wiki.openstreetmap.org/wiki/Map_features)
bus_stops = osm_points({"highway": "bus_stop"}, "bus stops")
chargers = osm_points({"amenity": "charging_station"}, "EV charging points")

centroids = b[["pand_id", "geometry"]].copy()
centroids["geometry"] = centroids.geometry.representative_point()

def nearest_distance(points: gpd.GeoDataFrame, col: str) -> None:
    if len(points) == 0:
        b[col] = float("nan")
        return
    joined = gpd.sjoin_nearest(centroids, points[["geometry"]], how="left",
                               distance_col=col)
    joined = joined.drop_duplicates("pand_id")      # equal distances give duplicate rows
    b[col] = joined.set_index("pand_id").loc[b["pand_id"], col].round(0).values

nearest_distance(bus_stops, "dist_bus_stop_m")
nearest_distance(chargers, "dist_charger_m")
b["bus_within_400m"] = b["dist_bus_stop_m"] <= 400

print(f"  buildings within 400 m of a bus stop: {100 * b['bus_within_400m'].mean():.0f}%")
print(f"  median distance to a public charger: {b['dist_charger_m'].median():.0f} m")

tu.write_layer(b, "buildings")
if len(bus_stops):
    tu.write_layer(bus_stops, "bus_stops")
if len(chargers):
    tu.write_layer(chargers, "charge_points")

# CBS average distances (registered), for comparison
for col, key in [("treinstation_gemiddelde_afstand_in_km", "cbs_dist_train_station_km"),
                 ("grote_supermarkt_gemiddelde_afstand_in_km", "cbs_dist_supermarket_km"),
                 ("basisonderwijs_gemiddelde_afstand_in_km", "cbs_dist_primary_school_km")]:
    if col in boundary.columns and boundary[col].notna().iloc[0]:
        m.setdefault("mobility", {})[key] = float(boundary[col].iloc[0])
m.setdefault("mobility", {})["method"] = "straight-line distance to nearest OSM feature"
tu.record_source(m, "openstreetmap", url="https://overpass-api.de", provider="OSM contributors",
                 licence="ODbL 1.0", provenance="registered (community)",
                 retrieved=tu.folder_fetched_on(tu.RAW / "osm_cache", osm_cache_before))
tu.save_manifest(m)
