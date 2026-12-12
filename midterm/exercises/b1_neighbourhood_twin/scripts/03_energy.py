"""Step 3: energy demand (CBS averages x dwellings) and rooftop PV potential (3D BAG roofs x PVGIS)."""
import twin_utils as tu

m = tu.load_manifest()
A = m["assumptions"]
CBS = m["cbs_figures_2024"]
b = tu.read_layer("buildings")
boundary = tu.read_layer("boundary")

# Demand: only for buildings with dwellings, NULL for the others
res_mask = b["is_residential"]
b["gas_m3_yr"] = (b["n_dwellings"] * CBS["avg_gas_m3_per_dwelling"]).where(res_mask).round(0)
b["elec_kwh_yr"] = (b["n_dwellings"] * CBS["avg_electricity_kwh_per_dwelling"]).where(res_mask).round(0)
b["co2_t_yr"] = ((b["gas_m3_yr"] * A["co2_kg_per_m3_gas"]
                  + b["elec_kwh_yr"] * A["co2_kg_per_kwh_electricity"]) / 1000).round(2)
b["eui_kwh_m2"] = (b["elec_kwh_yr"] / b["floor_area_m2"]).where(b["floor_area_m2"] > 0).round(0)


def pvgis_yield(lat: float, lon: float) -> tuple[float, str]:
    """kWh per kWp per year from PVGIS 5.3, or the manifest fallback if PVGIS does not answer."""
    url = "https://re.jrc.ec.europa.eu/api/v5_3/PVcalc"
    params = {"lat": lat, "lon": lon, "peakpower": 1, "loss": 14,
              "optimalinclination": 1, "outputformat": "json"}
    try:
        data = tu.get_json(url, params=params, cache_name=f"pvgis_pvcalc_{lat}_{lon}", timeout=60)
        return float(data["outputs"]["totals"]["fixed"]["E_y"]), "modelled (PVGIS 5.3)"
    except Exception as exc:
        print(f"  PVGIS not available ({str(exc)[:120]}); using fallback yield")
        return float(A["pv_yield_kwh_per_kwp_fallback"]), "assumed (fallback)"


centre = boundary.to_crs(tu.CRS_WGS).geometry.iloc[0].centroid
yield_kwh_kwp, yield_class = pvgis_yield(round(centre.y, 4), round(centre.x, 4))
print(f"  PV yield used: {yield_kwh_kwp:.0f} kWh/kWp/year  [{yield_class}]")

# No fillna(0): without 3D BAG roof data the potential is unknown
usable_m2 = (b["roof_flat_m2"] * A["pv_usable_fraction_flat_roof"]
             + b["roof_sloped_m2"] * A["pv_usable_fraction_sloped_roof"])
b["pv_usable_roof_m2"] = usable_m2.round(1)
# TODO: kWp = usable roof area / m2 per kWp (manifest); kWh per year = kWp x yield
b["pv_kwp"] = (usable_m2 / A["pv_m2_per_kwp"]).round(1)
b["pv_kwh_yr"] = (b["pv_kwp"] * yield_kwh_kwp).round(0)
b["pv_cover_pct"] = (100 * b["pv_kwh_yr"] / b["elec_kwh_yr"]).where(b["elec_kwh_yr"] > 0).round(0)

# Plausibility check: the roofs cannot cover more than the land
roof_total_m2 = (b["roof_flat_m2"].fillna(0) + b["roof_sloped_m2"].fillna(0)).sum()
land_m2 = boundary.geometry.area.iloc[0]
print(f"  total roof area {roof_total_m2 / 1e4:.1f} ha on {land_m2 / 1e4:.1f} ha of neighbourhood")
if roof_total_m2 > land_m2:
    raise SystemExit("Implausible: more roof than land. Check how the 3D BAG roof parts "
                     "were aggregated in 02_buildings.py.")

res = b[res_mask]
print(f"  residential buildings: {len(res)}, dwellings counted: {int(res['n_dwellings'].sum())} "
      f"(CBS woningvoorraad: {CBS['dwellings']})")
print(f"  modelled gas demand: {res['gas_m3_yr'].sum()/1e6:.2f} million m3/yr; "
      f"electricity: {res['elec_kwh_yr'].sum()/1e6:.2f} GWh/yr")
print(f"  rooftop PV potential: all buildings {b['pv_kwh_yr'].sum()/1e6:.2f} GWh/yr, "
      f"residential {res['pv_kwh_yr'].sum()/1e6:.2f} GWh/yr")

tu.write_layer(b, "buildings")
m["energy"] = {"pv_yield_kwh_per_kwp": yield_kwh_kwp, "pv_yield_class": yield_class,
               "demand_method": "CBS 2024 neighbourhood average per dwelling x dwellings per building",
               "demand_class": "modelled",
               "non_residential_demand": "not available (null)"}
tu.record_source(m, "pvgis", url="https://re.jrc.ec.europa.eu/api/v5_3/PVcalc", provider="EU JRC",
                 licence="record from the PVGIS website", provenance="modelled",
                 retrieved=tu.fetched_on("pvgis_pvcalc"))
tu.save_manifest(m)
