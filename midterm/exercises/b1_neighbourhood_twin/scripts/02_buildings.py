"""Step 2: the building spine. BAG buildings and units, 3D BAG heights and roofs, joined on pand_id."""
import twin_utils as tu

m = tu.load_manifest()
boundary = tu.read_layer("boundary")
bbox = tuple(m["area"]["bbox_rd"])

# 1. BAG buildings (panden) in the download box, then those of the neighbourhood
print("Downloading BAG panden ...")
pand = tu.wfs_get_all(tu.BAG_WFS, "bag:pand", bbox, cache_name="bag_pand")
tu.require_columns(pand, ["identificatie", "bouwjaar", "status", "aantal_verblijfsobjecten"], "BAG pand (WFS)")
pand = pand.drop_duplicates(subset="identificatie")

# TODO 1: keep the buildings whose representative point lies inside the boundary
inside = pand.representative_point().within(boundary.geometry.iloc[0])
pand = pand[inside].copy()
IN_USE = {"Pand in gebruik", "Pand in gebruik (niet ingemeten)", "Verbouwing pand"}
pand = pand[pand["status"].isin(IN_USE)]
pand = pand.rename(columns={"identificatie": "pand_id", "bouwjaar": "year_built"})
pand = pand[["pand_id", "year_built", "status", "aantal_verblijfsobjecten", "geometry"]]
pand["footprint_m2"] = pand.geometry.area.round(1)
print(f"  {len(pand)} buildings in use inside {m['area']['name']}")

# 2. BAG units (verblijfsobjecten): floor area and use per building
print("Downloading BAG verblijfsobjecten ...")
vbo = tu.wfs_get_all(tu.BAG_WFS, "bag:verblijfsobject", bbox, cache_name="bag_vbo")
tu.require_columns(vbo, ["identificatie", "pandidentificatie", "oppervlakte", "gebruiksdoel", "status", "postcode"],
                   "BAG verblijfsobject (WFS)")
vbo = vbo.drop_duplicates(subset="identificatie")
vbo = vbo[vbo["pandidentificatie"].isin(pand["pand_id"])].copy()
VBO_IN_USE = {"Verblijfsobject in gebruik", "Verblijfsobject in gebruik (niet ingemeten)",
              "Verbouwing verblijfsobject"}
vbo = vbo[vbo["status"].isin(VBO_IN_USE)]
vbo["is_dwelling"] = vbo["gebruiksdoel"].str.contains("woonfunctie", na=False)

per_building = (vbo.groupby("pandidentificatie")
                   .agg(n_units=("identificatie", "size"),
                        n_dwellings=("is_dwelling", "sum"),
                        floor_area_m2=("oppervlakte", "sum"))
                   .reset_index()
                   .rename(columns={"pandidentificatie": "pand_id"}))
print(f"  {len(vbo)} units in use, of which {int(vbo['is_dwelling'].sum())} dwellings")

# 3. 3D BAG lod22, requested for the boundary bounds (no margin)
print("Downloading 3D BAG lod22 ...")
bounds = tuple(m["area"]["bounds_rd"])
b3 = tu.wfs_get_all(tu.BAG3D_WFS, "BAG3D:lod22", bounds, cache_name="bag3d_lod22",
                    page_size=100000, crs_label="EPSG:28992")
tu.require_columns(b3, ["identificatie", "b3_dd_id", "b3_h_maaiveld", "b3_h_50p", "b3_h_max", "b3_dak_type",
                        "b3_opp_dak_plat", "b3_opp_dak_schuin", "b3_volume_lod22", "b3_pw_bron"], "3D BAG lod22 (WFS)")
b3["pand_id"] = b3["identificatie"].map(tu.strip_bag_prefix)   # NL.IMBAG.Pand.0153... -> 0153...

# One row per roof part. Building values repeat on every part: take them once.
# Roof height = median height of each part, weighted by the part's area.
print(f"  3D BAG: {len(b3)} roof parts for {b3['pand_id'].nunique()} buildings "
      f"({len(b3) / b3['pand_id'].nunique():.1f} parts per building)")
b3["part_area_m2"] = b3.geometry.area
b3["h50_x_area"] = b3["b3_h_50p"] * b3["part_area_m2"]
# TODO 3: complete agg() so that every pand_id gets one row. For each column decide:
#   the same on every roof part of a building -> "first"; differs per roof part -> "max" or "sum".
#   ground_m_nap      <- b3_h_maaiveld
#   roof_max_m_nap    <- b3_h_max (highest roof part)
#   roof_type         <- b3_dak_type
#   roof_flat_m2      <- b3_opp_dak_plat
#   roof_sloped_m2    <- b3_opp_dak_schuin
#   volume_lod22_m3   <- b3_volume_lod22
b3_agg = (b3.groupby("pand_id")
            .agg(n_roof_parts=("b3_dd_id", "size"),
                 h50_x_area=("h50_x_area", "sum"),
                 part_area_m2=("part_area_m2", "sum"),
                 ground_m_nap=("b3_h_maaiveld", "first"),
                 roof_max_m_nap=("b3_h_max", "max"),
                 roof_type=("b3_dak_type", "first"),
                 roof_flat_m2=("b3_opp_dak_plat", "first"),
                 roof_sloped_m2=("b3_opp_dak_schuin", "first"),
                 volume_lod22_m3=("b3_volume_lod22", "first"),
                 pointcloud_source=("b3_pw_bron", "first"))
            .reset_index())
for col in ["ground_m_nap", "roof_max_m_nap", "roof_type", "roof_flat_m2",
            "roof_sloped_m2", "volume_lod22_m3"]:
    if col not in b3_agg.columns:
        b3_agg[col] = float("nan")            # placeholder until TODO 3 is done
b3_agg["roof_mean_m_nap"] = (b3_agg["h50_x_area"] / b3_agg["part_area_m2"]).round(2)
b3_agg = b3_agg.drop(columns=["h50_x_area", "part_area_m2"])
b3_agg["height_m"] = (b3_agg["roof_mean_m_nap"] - b3_agg["ground_m_nap"]).round(1)

# 4. Join on pand_id
buildings = (pand.merge(per_building, on="pand_id", how="left")
                 .merge(b3_agg, on="pand_id", how="left"))
buildings[["n_units", "n_dwellings"]] = buildings[["n_units", "n_dwellings"]].fillna(0).astype(int)
buildings["is_residential"] = buildings["n_dwellings"] > 0
matched = buildings["height_m"].notna().mean() * 100
print(f"  3D BAG match: {matched:.1f}% of buildings have a height")

tu.write_layer(buildings, "buildings")
tu.write_layer(vbo[["identificatie", "pandidentificatie", "oppervlakte",
                    "gebruiksdoel", "postcode", "is_dwelling", "geometry"]], "vbo_points")

tu.record_source(m, "bag", url=tu.BAG_WFS, provider="Kadaster via PDOK",
                 licence="record from dataset page", provenance="registered",
                 retrieved=tu.fetched_on("bag_pand", "bag_vbo"))
tu.record_source(m, "bag3d_lod22", url=tu.BAG3D_WFS, provider="3DGI / TU Delft",
                 licence="record from 3dbag.nl", provenance="modelled",
                 note="one row per roof part; height_m = area-weighted b3_h_50p - b3_h_maaiveld",
                 retrieved=tu.fetched_on("bag3d_lod22"))
tu.save_manifest(m)
