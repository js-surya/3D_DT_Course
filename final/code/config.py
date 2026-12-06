"""Shared configuration for the Enschede 3D Medical Drone Corridor Digital Twin."""

AOI_WGS84 = {
    "min_lon": 6.8300,
    "min_lat": 52.2100,
    "max_lon": 6.9050,
    "max_lat": 52.2480,
}

# Approximate RD New (EPSG:28992) bounding box matching AOI_WGS84
AOI_RD_NEW = {
    "min_x": 253000,
    "min_y": 470000,
    "max_x": 258300,
    "max_y": 474300,
}

HUBS = {
    "ut_campus": {
        "name": "University of Twente / Kennispark",
        "lat": 52.2390,
        "lon": 6.8520,
        "elev_agl_m": 15.0,
    },
    "mst_hospital": {
        "name": "Medisch Spectrum Twente (MST)",
        "lat": 52.2162,
        "lon": 6.8908,
        "elev_agl_m": 25.0,
    },
}

DRONE_PROFILES = {
    "avy_aera": {
        "label": "Avy Aera VTOL",
        "max_wind_ms": 12.5,
        "cruise_speed_ms": 20.0,
    },
    "rigitech_eiger": {
        "label": "RigiTech Eiger",
        "max_wind_ms": 15.0,
        "cruise_speed_ms": 24.0,
    },
}

ENDPOINTS = {
    "open_meteo": (
        "https://api.open-meteo.com/v1/forecast"
        "?latitude=52.2276&longitude=6.8714"
        "&hourly=wind_speed_10m,wind_speed_80m,wind_speed_120m,"
        "wind_direction_10m,wind_direction_80m,wind_gusts_10m,precipitation"
        "&wind_speed_unit=ms&forecast_days=1"
    ),
    "pdok_bag_pand": "https://api.pdok.nl/kadaster/bag/ogc/v2/collections/pand/items",
    "pdok_bgt_water": "https://api.pdok.nl/lv/bgt/ogc/v1/collections/waterdeel/items",
    "pdok_bgt_green": "https://api.pdok.nl/lv/bgt/ogc/v1/collections/begroeidterreindeel/items",
    "pdok_ahn_wcs": "https://service.pdok.nl/rws/ahn/wcs/v1_0",
    "3dbag_tileset_lod22": "https://3dbag.fsn1.your-objectstorage.com/v20250903/cesium3dtiles/lod22/tileset.json",
    "3dbag_wfs": "https://data.3dbag.nl/api/BAG3D/wfs",
    "overpass": "https://overpass-api.de/api/interpreter",
}
