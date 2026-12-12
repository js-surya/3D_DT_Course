"""Step 0: check the Python packages and the connection to PDOK."""
import platform
import sys

print(f"Python {sys.version.split()[0]} on {platform.system()} {platform.machine()}")
ok = True
for name in ["geopandas", "shapely", "pyproj", "rasterio", "osmnx", "requests",
             "pandas", "numpy", "matplotlib", "pyogrio"]:
    try:
        mod = __import__(name)
        print(f"  OK   {name:12s} {getattr(mod, '__version__', '')}")
    except ImportError as exc:
        ok = False
        print(f"  FAIL {name:12s} {exc}")

try:
    import requests
    r = requests.get("https://api.pdok.nl/cbs/wijken-en-buurten-2024/ogc/v1/collections?f=json",
                     timeout=30)
    print(f"  network: PDOK answered with HTTP {r.status_code}")
except Exception as exc:
    ok = False
    print(f"  network: FAILED ({exc})")

print("\nEnvironment OK, continue with 01_area.py" if ok else "\nFix the FAIL lines above first.")
