"""Step 6: provenance per column, one cross-domain score, figures of record, exports."""
import json
from datetime import date

import pandas as pd

import twin_utils as tu

m = tu.load_manifest()
b = tu.read_layer("buildings")
boundary = tu.read_layer("boundary")

# 1. Provenance per column
PROV = {
    # column               domain      source                class        unit
    "pand_id":            ("spine",    "BAG (PDOK)",         "registered", "-"),
    "year_built":         ("spine",    "BAG (PDOK)",         "registered", "year"),
    "status":             ("spine",    "BAG (PDOK)",         "registered", "-"),
    "aantal_verblijfsobjecten": ("spine", "BAG (PDOK)",      "registered", "count"),
    "is_residential":     ("spine",    "n_dwellings > 0",    "derived",    "bool"),
    "ground_m_nap":       ("spine",    "3D BAG LoD2.2",      "modelled",   "m NAP"),
    "n_roof_parts":       ("spine",    "3D BAG LoD2.2 roof parts","derived","count"),
    "roof_mean_m_nap":    ("spine",    "3D BAG, area-weighted b3_h_50p","modelled","m NAP"),
    "roof_max_m_nap":     ("spine",    "3D BAG LoD2.2",      "modelled",   "m NAP"),
    "volume_lod22_m3":    ("spine",    "3D BAG LoD2.2",      "modelled",   "m3"),
    "pointcloud_source":  ("spine",    "3D BAG LoD2.2 metadata","registered","-"),
    "score_opportunity":  ("cross",    "weighted ranks (teaching weights)","assumed","0-1"),
    "footprint_m2":       ("spine",    "BAG geometry",       "derived",    "m2"),
    "n_units":            ("spine",    "BAG verblijfsobject","derived",    "count"),
    "n_dwellings":        ("spine",    "BAG verblijfsobject","derived",    "count"),
    "floor_area_m2":      ("spine",    "BAG verblijfsobject","registered", "m2"),
    "height_m":           ("spine",    "3D BAG LoD2.2",      "modelled",   "m"),
    "roof_type":          ("spine",    "3D BAG LoD2.2",      "modelled",   "-"),
    "roof_flat_m2":       ("spine",    "3D BAG LoD2.2",      "modelled",   "m2"),
    "roof_sloped_m2":     ("spine",    "3D BAG LoD2.2",      "modelled",   "m2"),
    "gas_m3_yr":          ("energy",   "CBS 2024 x dwellings","modelled",  "m3/yr"),
    "elec_kwh_yr":        ("energy",   "CBS 2024 x dwellings","modelled",  "kWh/yr"),
    "co2_t_yr":           ("energy",   "demand x assumed factors","modelled","tCO2/yr"),
    "eui_kwh_m2":         ("energy",   "elec / floor area",  "derived",    "kWh/m2/yr"),
    "pv_usable_roof_m2":  ("energy",   "3D BAG x assumed fractions","modelled","m2"),
    "pv_kwp":             ("energy",   "usable roof / assumed m2 per kWp","modelled","kWp"),
    "pv_kwh_yr":          ("energy",   "kWp x PVGIS yield",  "modelled",   "kWh/yr"),
    "pv_cover_pct":       ("energy",   "pv / electricity",   "derived",    "%"),
    "canopy_pct_25m":     ("ecology",  "canopy / ring area", "derived",    "%"),
    # TODO: add the rows for canopy_m2_25m and dist_bus_stop_m
    "canopy_m2_25m":      ("ecology",  "canopy mask within 25 m", "derived", "m2"),
    "dist_bus_stop_m":    ("mobility", "OSM bus stops",       "derived",    "m"),
    "dist_charger_m":     ("mobility", "OSM charging stations","derived",  "m"),
    "bus_within_400m":    ("mobility", "dist <= 400 m (assumed rule)","derived","bool"),
}
prov = pd.DataFrame([(c, *v) for c, v in PROV.items()],
                    columns=["column", "domain", "source", "provenance_class", "unit"])
prov["computed"] = date.today().isoformat()
missing = [c for c in b.columns if c not in PROV and c != "geometry"]
if missing:
    print(f"  WARNING: columns without provenance: {missing}")
prov.to_csv(tu.OUTPUTS / "columns_provenance.csv", index=False)

# 2. Cross-domain example: high gas use, PV potential, little canopy, close to a bus stop.
#    The weights are assumed (for teaching), not a policy choice.
res = b[b["is_residential"]].copy()
def rank01(s, ascending=True):
    return s.rank(pct=True, ascending=ascending)

res["score_opportunity"] = (
      0.35 * rank01(res["gas_m3_yr"])
    + 0.35 * rank01(res["pv_kwh_yr"])
    + 0.15 * rank01(res["canopy_pct_25m"], ascending=False)
    + 0.15 * rank01(res["dist_bus_stop_m"], ascending=False)
).round(3)
b = b.drop(columns="score_opportunity", errors="ignore")      # in case this script runs again
b = b.merge(res[["pand_id", "score_opportunity"]], on="pand_id", how="left")
top = res.nlargest(10, "score_opportunity")[["pand_id", "year_built", "gas_m3_yr",
                                              "pv_kwh_yr", "canopy_pct_25m", "dist_bus_stop_m"]]
print("  top 10 'opportunity' buildings:")
print(top.to_string(index=False))

# 3. Figures of record: one record per published number
n_res = int(b["is_residential"].sum())
figures = {
    "buildings_in_use": {
        "value": int(len(b)), "unit": "count", "class": "registered",
        "basis": "BAG panden in use whose representative point lies in the buurt (includes garages and sheds)"},
    "residential_buildings": {
        "value": n_res, "unit": "count", "class": "derived",
        "basis": "buildings with at least one dwelling unit (woonfunctie) in use"},
    "dwellings_counted": {
        "value": int(b["n_dwellings"].sum()), "unit": "count", "class": "derived",
        "basis": "BAG units in use with woonfunctie",
        "reference": m["cbs_figures_2024"]["dwellings"], "reference_source": "CBS woningvoorraad 2024"},
    "bag3d_match": {
        "value": round(100 * float(b["height_m"].notna().mean()), 1), "unit": "%", "class": "derived",
        "basis": "share of buildings in use that have a 3D BAG LoD2.2 height"},
    "gas_demand_residential": {
        "value": round(float(res["gas_m3_yr"].sum()) / 1e6, 3), "unit": "million m3/yr", "class": "modelled",
        "basis": "CBS 2024 average gas use per dwelling x dwellings"},
    "electricity_demand_residential": {
        "value": round(float(res["elec_kwh_yr"].sum()) / 1e6, 3), "unit": "GWh/yr", "class": "modelled",
        "basis": "CBS 2024 average electricity delivery per dwelling x dwellings"},
    "pv_potential_residential": {
        "value": round(float(res["pv_kwh_yr"].sum()) / 1e6, 3), "unit": "GWh/yr", "class": "modelled",
        "basis": "residential roofs, assumed usable fractions and kWp density, PVGIS yield"},
    "pv_potential_all_roofs": {
        "value": round(float(b["pv_kwh_yr"].sum()) / 1e6, 3), "unit": "GWh/yr", "class": "modelled",
        "basis": "all roofs with 3D BAG data, same assumptions"},
    "canopy_cover": {
        "value": m["ecology"]["canopy_cover_pct_neighbourhood"], "unit": "%", "class": "modelled",
        "basis": "share of the buurt area with vegetation of 3 m or higher (AHN)"},
    "share_within_400m_bus_stop": {
        "value": round(100 * float(res["bus_within_400m"].mean()), 1), "unit": "%", "class": "derived",
        "basis": "residential buildings, straight-line distance to the nearest OSM bus stop"},
}
for k in figures:
    figures[k]["area"] = m["area"]["buurtcode"]
    figures[k]["date"] = date.today().isoformat()
(tu.OUTPUTS / "figures_of_record.json").write_text(json.dumps(figures, indent=2), encoding="utf-8")
print("  figures of record:")
for k, v in figures.items():
    print(f"    {k:32s} {v['value']} {v['unit']}  [{v['class']}]")

# 4. Exports
tu.write_layer(b, "buildings")
b.to_crs(tu.CRS_WGS).to_file(tu.OUTPUTS / "buildings.geojson", driver="GeoJSON")
boundary.to_crs(tu.CRS_WGS).to_file(tu.OUTPUTS / "boundary.geojson", driver="GeoJSON")
b.drop(columns="geometry").to_csv(tu.OUTPUTS / "buildings.csv", index=False)
print(f"  exports written to {tu.OUTPUTS}")
