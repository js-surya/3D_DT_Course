"""Step 1: probe the sources, take the boundary from CBS and write the area manifest."""
from datetime import date

import numpy as np
import pandas as pd
import requests

import twin_utils as tu

BUURTCODE = "BU01530301"          # Twekkelerveld, Enschede
CBS_NODATA = -99990               # CBS writes -99997 for "not available"

# 1. Probe each service once
PROBES = {
    "cbs_buurten_2024": f"{tu.CBS_ITEMS}?buurtcode={BUURTCODE}&f=json",
    "bag_wfs": f"{tu.BAG_WFS}?service=WFS&request=GetCapabilities",
    "bag3d_wfs": f"{tu.BAG3D_WFS}?service=WFS&request=GetCapabilities",
    "ahn_wcs": f"{tu.AHN_WCS}?service=WCS&version=2.0.1&request=GetCapabilities",
    "overpass_osm": "https://overpass-api.de/api/status",
}

rows = []
for name, url in PROBES.items():
    try:
        r = requests.get(url, headers=tu.HEADERS, timeout=60)
        status, note = r.status_code, r.headers.get("Content-Type", "")
    except Exception as exc:
        status, note = "ERROR", str(exc)[:120]
    rows.append({"source": name, "url": url, "status": status,
                 "note": note, "probed": date.today().isoformat()})
    print(f"  probe {name:18s} -> {status}")
probe = pd.DataFrame(rows)
probe.to_csv(tu.RAW / "probe_log.csv", index=False)

# 2. Boundary from CBS (OGC API Features, snake_case attribute names)
fc = tu.get_json(tu.CBS_ITEMS, params={"buurtcode": BUURTCODE, "f": "json"},
                 cache_name="cbs_buurt")
boundary = tu.features_to_gdf(fc, tu.CRS_WGS).to_crs(tu.CRS_RD)
assert len(boundary) == 1, "expected exactly one neighbourhood polygon"
if boundary["buurtcode"].iloc[0] != BUURTCODE:
    raise SystemExit(f"data/raw holds {boundary['buurtcode'].iloc[0]}, not {BUURTCODE}: "
                     "use a new project folder for each neighbourhood.")

num_cols = boundary.select_dtypes("number").columns
boundary[num_cols] = boundary[num_cols].mask(boundary[num_cols] <= CBS_NODATA)   # -99997 -> NULL

KEEP = ["buurtcode", "buurtnaam", "wijkcode", "gemeentecode", "gemeentenaam",
        "aantal_inwoners", "aantal_huishoudens", "woningvoorraad",
        "gemiddeld_aardgasverbruik", "gemiddelde_elektriciteitslevering",
        "gemiddelde_elektriciteitsteruglevering", "percentage_woningen_met_zonnestroom",
        "percentage_aardgaswoningen", "percentage_woningen_met_stadsverwarming",
        "percentage_huurwoningen", "oppervlakte_land_in_ha", "meest_voorkomende_postcode",
        "treinstation_gemiddelde_afstand_in_km", "grote_supermarkt_gemiddelde_afstand_in_km",
        "basisonderwijs_gemiddelde_afstand_in_km"]
tu.require_columns(boundary, KEEP, "CBS buurten (OGC API)")
boundary = boundary[KEEP + ["geometry"]]

props = boundary.iloc[0]
print(f"  {props['buurtnaam']} ({props['buurtcode']}), {props['gemeentenaam']}, "
      f"{props['aantal_inwoners']:.0f} inhabitants, {props['woningvoorraad']:.0f} dwellings")
tu.write_layer(boundary, "boundary")


def val(key):
    """Value for the manifest; NULL stays None, never 0."""
    v = props[key]
    if v is None or (isinstance(v, float) and np.isnan(v)):
        return None
    return v.item() if hasattr(v, "item") else v


# 3. Area manifest
MARGIN_M = 100                    # download box = boundary bounds + 100 m
minx, miny, maxx, maxy = boundary.total_bounds
manifest = {
    "area": {
        "name": val("buurtnaam"),
        "buurtcode": val("buurtcode"),
        "wijkcode": val("wijkcode"),
        "gemeentecode": val("gemeentecode"),
        "gemeente": val("gemeentenaam"),
        "boundary_source": "CBS Wijken en Buurten 2024 via PDOK OGC API Features",
        "boundary_class": "registered",
        "bounds_rd": [round(minx), round(miny), round(maxx), round(maxy)],
        "bbox_rd": [round(minx) - MARGIN_M, round(miny) - MARGIN_M,
                    round(maxx) + MARGIN_M, round(maxy) + MARGIN_M],
        "bbox_margin_m": MARGIN_M,
        "crs_analysis": tu.CRS_RD,
        "crs_web": tu.CRS_WGS,
    },
    "cbs_figures_2024": {
        "inhabitants": val("aantal_inwoners"),
        "households": val("aantal_huishoudens"),
        "dwellings": val("woningvoorraad"),
        "avg_gas_m3_per_dwelling": val("gemiddeld_aardgasverbruik"),
        "avg_electricity_kwh_per_dwelling": val("gemiddelde_elektriciteitslevering"),
        "avg_electricity_feed_in_kwh_per_dwelling": val("gemiddelde_elektriciteitsteruglevering"),
        "pct_dwellings_with_pv": val("percentage_woningen_met_zonnestroom"),
        "pct_dwellings_with_gas": val("percentage_aardgaswoningen"),
        "pct_dwellings_district_heating": val("percentage_woningen_met_stadsverwarming"),
        "pct_rental_dwellings": val("percentage_huurwoningen"),
        "most_common_postcode4": val("meest_voorkomende_postcode"),
        "class": "registered",
        "note": "null = not available in the CBS table (sentinel -99997)",
    },
    "assumptions": {
        "co2_kg_per_m3_gas": 1.78,          # current values: co2emissiefactoren.nl
        "co2_kg_per_kwh_electricity": 0.27,
        "pv_usable_fraction_flat_roof": 0.5,
        "pv_usable_fraction_sloped_roof": 0.3,
        "pv_m2_per_kwp": 5.0,
        "pv_yield_kwh_per_kwp_fallback": 950,
        "tree_height_threshold_m": 3.0,
        "canopy_buffer_m": 25,
        "class": "assumed",
    },
    "sources": {},
}
for key in ("avg_gas_m3_per_dwelling", "avg_electricity_kwh_per_dwelling", "dwellings"):
    if manifest["cbs_figures_2024"][key] is None:
        raise SystemExit(f"CBS figure '{key}' is not available for this area; "
                         "the energy step cannot run without it.")
tu.record_source(manifest, "cbs_wijken_buurten_2024",
                 url=tu.CBS_ITEMS, provider="CBS via PDOK",
                 licence="RECORD THE LICENCE AS DECLARED ON THE PDOK DATASET PAGE",
                 provenance="registered", retrieved=tu.fetched_on("cbs_buurt"))
tu.save_manifest(manifest)
print(f"  manifest written -> {tu.MANIFEST}")
print(f"  boundary bounds (RD New): {manifest['area']['bounds_rd']}; "
      f"download box with {MARGIN_M} m margin: {manifest['area']['bbox_rd']}")
