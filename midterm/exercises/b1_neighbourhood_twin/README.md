# B1 Cross-domain digital twin: Twekkelerveld, Enschede

Exercise 08b "Connecting open data into a neighbourhood digital twin". One GeoPackage with one building table where energy, ecology (tree canopy) and mobility are joined on the BAG pand_id.

## What is in this folder

| File | What it is |
| --- | --- |
| `data/processed/twin_twekkelerveld.gpkg` | the twin: layers `boundary`, `buildings` (2571 rows, 33 columns), `vbo_points`, `bus_stops`, `charge_points` |
| `data/processed/canopy_mask_05m.tif` | tree canopy mask (0/1, 0.5 m) from AHN DSM minus DTM |
| `area_manifest.json` | everything known about the area plus the assumptions (licence for CBS filled in) |
| `outputs/columns_provenance.csv` | one row per column: domain, source, provenance class, unit |
| `outputs/figures_of_record.json` | the headline figures with unit, class and date |
| `outputs/answers_questions.md` | my answers to questions 1 to 20 |
| `outputs/log_*.txt` | console output of every script run |
| `twin_twekkelerveld.qgz` | QGIS project with the styled layers and the print layout |
| `scripts/` | scripts 00 to 06 from the exercise with the TODOs completed, plus `07_qgis_layout.py` (exports the print layout with PyQGIS) and `08_qgis_3d.py` (opens the 3D view in QGIS) |

The 38 MB canopy height model (`chm_05m.tif`) and the raw downloads are not included. Running the scripts again makes them.

## How to run

```bash
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cd scripts
python 00_setup_check.py
python 01_area.py      # then fill in the licence in area_manifest.json again
python 02_buildings.py
python 03_energy.py
python 04_ecology.py
python 05_mobility.py
python 06_integrate.py
```

Print layout (uses the Python inside QGIS):

```bash
/Applications/QGIS-final-4_4_0.app/Contents/MacOS/python 07_qgis_layout.py
```

## Data sources and licences

- CBS Wijken en Buurten 2024 via PDOK (CC BY 4.0)
- BAG via PDOK (CC0), 3D BAG by tudelft3d and 3DGI (CC BY 4.0)
- AHN DSM and DTM 0.5 m via PDOK WCS (CC0)
- PVGIS 5.3 (EU JRC)
- Bus stops and charging points: © OpenStreetMap contributors, ODbL. The OSM layers in the GeoPackage stay under the ODbL.

## Credits

Based on the course workbook and starter scripts by Rakibun Athid (twinlink.eu / University of Twente), October 2026.
