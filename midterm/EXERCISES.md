# Exercises – Answer Sheet

### LIST OF EXERCISES

**Student name:** Surya JS
**Date:** 16 December 2026

The exercises count for 5% of the final grade (results 2% + reflection 3%). Completing the other track as well gives a bonus of +2%.

## How to fill in this sheet

1. Choose **one** track and tick it below.
2. For each exercise in your track, give:
   - **Result:** one or two screenshots, an output file or a link that shows the exercise works.
   - **Reflection:** about half a page that answers the three questions.
3. Put your screenshots and output files in [`figures/track-a/`](figures/track-a/) or [`figures/track-b/`](figures/track-b/) and link or embed them with relative paths, e.g. `![Exercise 1](figures/track-a/ex1_result.png)`.
4. For the bonus, also fill in the section of the other track. Delete the section of a track you did not do.

## Chosen track

- [ ] **Track A – no programming:** the 5 initial exercises
- [x] **Track B – advanced (programming needed):** cross-domain digital twin and sensor data integration
- [ ] **Bonus:** I completed both tracks

---

## Track A – no programming

### Exercise A1: _name of the exercise_

**Result**

![Exercise A1 result](figures/track-a/a1_result.png)

_Optional: link to an output file or online result._

**Reflection**

- **What did you do?**
  _Your answer here._
- **What did you struggle with, and how did you solve it?**
  _Your answer here._
- **How useful is it for your own digital twin? Will you use it in your final?**
  _Your answer here._

### Exercise A2: _name of the exercise_

**Result**

![Exercise A2 result](figures/track-a/a2_result.png)

_Optional: link to an output file or online result._

**Reflection**

- **What did you do?**
  _Your answer here._
- **What did you struggle with, and how did you solve it?**
  _Your answer here._
- **How useful is it for your own digital twin? Will you use it in your final?**
  _Your answer here._

### Exercise A3: _name of the exercise_

**Result**

![Exercise A3 result](figures/track-a/a3_result.png)

_Optional: link to an output file or online result._

**Reflection**

- **What did you do?**
  _Your answer here._
- **What did you struggle with, and how did you solve it?**
  _Your answer here._
- **How useful is it for your own digital twin? Will you use it in your final?**
  _Your answer here._

### Exercise A4: _name of the exercise_

**Result**

![Exercise A4 result](figures/track-a/a4_result.png)

_Optional: link to an output file or online result._

**Reflection**

- **What did you do?**
  _Your answer here._
- **What did you struggle with, and how did you solve it?**
  _Your answer here._
- **How useful is it for your own digital twin? Will you use it in your final?**
  _Your answer here._

### Exercise A5: _name of the exercise_

**Result**

![Exercise A5 result](figures/track-a/a5_result.png)

_Optional: link to an output file or online result._

**Reflection**

- **What did you do?**
  _Your answer here._
- **What did you struggle with, and how did you solve it?**
  _Your answer here._
- **How useful is it for your own digital twin? Will you use it in your final?**
  _Your answer here._

---

## Track B – advanced

### Exercise B1: Cross-domain digital twin

**Result**

![Exercise B1 result: print layout of tree canopy within 25 m of each building in Twekkelerveld](figures/track-b/b1_result.png)

![Exercise B1: 3D map view in QGIS, buildings extruded by height_m](figures/track-b/b1_3d_view.png)

Code, GeoPackage, manifest, provenance table, figures of record and my answers to the 20 questions: [`exercises/b1_neighbourhood_twin/`](exercises/b1_neighbourhood_twin/). The answers are in [`answers_questions.md`](exercises/b1_neighbourhood_twin/outputs/answers_questions.md).

Main figures from my run (12-12-2026): 2571 buildings in use, 2385 dwellings, 87.5 % of the buildings matched to a 3D BAG height, 1.84 million m3 gas and 4.91 GWh electricity per year (modelled), 12.72 GWh/yr rooftop PV potential, 8.5 % tree canopy and 100 % of the homes within 400 m of a bus stop.

**Reflection**

- **What did you do?**
  I built the small neighbourhood twin of Twekkelerveld from open data only. I ran the scripts 01 to 06 in a Python 3.12 environment and completed the TODOs: the filter on the representative point, stripping the NL.IMBAG.Pand prefix so BAG and 3D BAG join, the groupby on the roof parts, the PV formula, the canopy condition, the OSM tags and the provenance rows. After every part I compared my output with the reference values and they matched. In QGIS I styled the buildings by canopy within 25 m, made the print layout and the 3D view with the buildings extruded by height_m. I wrote a small PyQGIS script for the layout so I can export it again after a rerun. I also checked the canopy figure with zonal statistics (8.49 % against 8.5 % from the script) and tested the tree threshold for question 11.
- **What did you struggle with, and how did you solve it?**
  The roof aggregation was the most confusing part. I first did not get why the roof areas should be taken with "first", but after looking at the 3D BAG table I saw that one building has several roof part rows that all repeat the same building area, so summing gives far too much roof. The canopy threshold also surprised me: 2 m gives 11.5 % and 5 m gives 5.2 %, so one assumed number changes the result by a factor of two. I also copied the grey "buildings: not available" layer from the energy part into my canopy map, but when I checked the output nothing was grey: canopy_pct_25m has a value for every building, so the trick only makes sense for columns like gas_m3_yr where non-residential buildings are NULL. I took it out of the legend so the map does not suggest missing data that is not there. On the practical side, QGIS saved absolute paths to my laptop in the project file (twice, every time I saved it again), which would break for anyone else, so I changed them to relative paths before uploading. The 3D map view also has no button or function to save an image, so I had to make the view bigger and take a screenshot of it.
- **How useful is it for your own digital twin? Will you use it in your final?**
  Very useful, also because Twekkelerveld lies inside the corridor of my own medical drone twin between the UT and MST. The same open sources (BAG, 3D BAG, AHN) are the core of my project, so I can directly reuse the way the exercise joins BAG and 3D BAG on the pand_id, the fix for the DTM holes before computing heights above ground, and the canopy mask, which for me are obstacle heights instead of a green indicator. I also want to copy the idea of an area manifest and a provenance row per column, because my ground risk layer mixes registered data (BAG functions), modelled data (heights) and assumed weights, and the user (the drone operator or the hospital) should be able to see which is which. The opportunity score itself I will not use, but the weighting question (Q16) is the same problem as the weights in my ground risk map.

### Exercise B2: Sensor data integration

**Result**

![Exercise B2 result: the temperature twin for SMC_19460 with map, data age warning, statistics and chart](figures/track-b/b2_result.png)

![Exercise B2: GET /api/twin executed in the FastAPI docs, 200 response with the sensor JSON](figures/track-b/b2_api_docs.png)

Experiments: threshold set to 7 °C, below the current reading, so the twin says "Above teaching threshold" while the measurement stays the same ([screenshot](figures/track-b/b2_threshold_experiment.png)), and the same code connected to the second sensor OHN_tw-5004 next to the UT campus ([screenshot](figures/track-b/b2_second_sensor.png)).

Code: [`exercises/b2_sensor_twin/`](exercises/b2_sensor_twin/).

**Reflection**

- **What did you do?**
  I built the temperature twin from the workshop: a FastAPI backend that reads measurement box SMC_19460 from the RIVM Samen Meten API, checks that the datastream really is temperature in °C from the right box, caches the result for five minutes and serves it at /api/twin. The page in HTML, CSS and JavaScript shows the latest value, the sensor on a Leaflet map and the last 24 observations, and asks the backend again every minute. I tested the endpoint in /docs and compared the newest value with the RIVM API directly (7.33 °C at 03:00 UTC on 10 December in both). Then I did the experiments: with the threshold at 7 °C the label changed to "Above teaching threshold" without the measurement changing, and by only changing thing_id and datastream_id in config.json the same code showed OHN_tw-5004. As my own extension I added a chart of the observations, the minimum, maximum and average, and a line that says how old the latest observation is.
- **What did you struggle with, and how did you solve it?**
  When I first opened the twin, SMC_19460 showed "Old observation". I thought my code was wrong, but when I checked the RIVM API the newest observation there was also from 10 December, so the sensor had simply stopped sending data for more than two days. The twin was right to flag it, but you only notice this if you read the small status line, so I added the age line with a warning in the panel. The table also has gaps (nothing between 04:00 and 15:00 on 9 December). In my first version of the chart Chart.js connected the points across the gap, which looked like a smooth warming trend over eleven hours that was never measured. I changed the chart so that the line breaks when there is more than two hours between observations, so the gap stays visible. A smaller thing: for every experiment I had to restart the server after changing config.json, because the config is only read at startup and --reload only watches the Python files.
- **How useful is it for your own digital twin? Will you use it in your final?**
  Yes, the structure is very close to what I need. My drone corridor twin already uses a FastAPI routing service and live weather, and this exercise showed me how to do it more carefully: keep the external API behind my own backend, cache it so I do not request it on every page load, keep the original observation time and flag old data instead of showing it as current. The stale SMC_19460 sensor is a good example of why that matters, because a drone operator should never see a two-day-old value as live conditions. The RIVM sensors themselves are less useful for me, because they measure temperature at street level and my routing needs wind at flight altitude, which I take from a forecast model. I might still show the nearest RIVM sensors as a ground check, for example OHN_tw-5004, which sits right next to the start of my corridor at the UT campus, since temperatures around 0 °C matter for battery performance.

