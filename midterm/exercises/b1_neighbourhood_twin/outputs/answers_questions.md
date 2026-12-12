# Neighbourhood digital twin Twekkelerveld - answers to the questions

Run on 12-12-2026. All my numbers came out the same as the reference run in the guide.

## Part 1

**Q1.** Practical: the CBS boundary is the same one the CBS statistics (inhabitants, dwellings, gas use) are counted in, so the figures and the polygon fit together. Scientific: anyone can download the same official boundary again with the buurtcode, so the result is reproducible. A polygon I draw myself is different every time.

**Q2.** EPSG:4326 is in degrees, so all areas and distances would be wrong (roof m2, the 25 m rings, the 400 m bus stop rule, the 100 m download margin). It would also not line up with BAG, 3D BAG and AHN, which are all in RD New.

**Q3.** For Aadorp these change: buurtcode, boundary, bounding box, the CBS figures (inhabitants, dwellings, average gas and electricity) and, a little bit, the PVGIS yield because the location changes. These stay the same: the CO2 factors, the usable roof fractions, the m2 per kWp, the 3 m tree threshold and the 400 m bus rule, because they are assumptions and not facts about the area.

## Part 2

**Q4.** The representative point is always inside the footprint, so each building counts for exactly one buurt. With "whole footprint inside" buildings on the border would be lost, and with "intersects" they would be counted in two buurten. A normal centroid can fall outside an L-shaped building, which is why representative_point is used.

**Q5.** The match was 87.5 % (2571 buildings, 321 without a height). Reasons: the building is newer than the AHN4 scan the 3D BAG is based on (median year_built of the missing ones is 2023), or the building has changed or is so small that 3D BAG could not reconstruct it.

**Q6.** The roof areas are building values that are repeated on every roof part row, so "sum" counts the same roof several times. That is how you end up with more roof than land. height_m is the area-weighted b3_h_50p minus the ground height, because b3_h_50p is in metres NAP (above sea level) and only describes one roof part. Subtracting b3_h_maaiveld gives the height above ground of the whole building.

## Part 3

**Q7.** The gas figure is just the CBS buurt average (770 m3) times the number of dwellings. It does not look at the building itself, so two identical terraced houses get exactly the same value. The energy labels (EP-online, RVO) or the Enexis small-consumption data per postcode would let a better twin tell them apart.

**Q8.** 2385 / 2351 = 1.014. The BAG I downloaded is from December 2026 while the CBS stock is for 1 January 2024, so new homes were added in between. CBS and BAG also don't define a dwelling in exactly the same way (for example units with a living function that CBS does not count as housing stock).

**Q9.** From the official list on CO2emissiefactoren.nl. The year matters because the factors change every year, especially electricity as more renewables are added to the grid. Without the year you can't compare results or update them later.

## Part 4

**Q10.** The filled terrain now also goes under buildings, so any building in the CHM shows up as an object several metres high. If only the buurt buildings were masked, the buildings just across the border would count as trees in the 25 m rings of the edge buildings. The 1 m buffer removes roof edges and walls, where the 0.5 m cells mix roof and ground and the footprint and the raster don't line up exactly.

**Q11.** With 3 m the canopy cover is 8.5 %. I tried both: 2 m gives 11.5 % (9.7 ha) and 5 m gives 5.2 % (4.4 ha). So the threshold alone changes the answer by a factor of two, which shows how much this "measured" figure is really a choice. After the test I set it back to 3 m and reran parts 4 to 6.

**Q12.** Trees grow, get cut and get planted, and buildings are added, so the canopy is only true for the year AHN4 was flown. If you compare with another year or another buurt without knowing the dates, you might report a change that is only a difference in when the data was collected.

## Part 5

**Q13.** It overstates access most for buildings behind the railway, the canal or large closed blocks, where you have to walk around to reach a stop that looks close on the map. For network distance: ox.graph_from_polygon(..., network_type="walk"), then ox.distance.nearest_nodes for the buildings and the stops, then ox.routing.shortest_path or networkx.shortest_path_length with weight="length".

**Q14.** You have to credit "© OpenStreetMap contributors" and say the data is under the ODbL. A map image is a "produced work", so only attribution is needed. If I publish the extracted data itself (the GeoPackage layers with OSM points), it has to be shared under the ODbL as well (share-alike).

## Part 6

**Q15.** Building 0153100000234881 (score 0.977) is a residential building from 2008 with 24 dwellings (registered, BAG). Its height of 7.2 m and its roof of 867 m2 flat and 17 m2 sloped come from the 3D BAG (measured from AHN4). The gas use of 18,480 m3 per year and the PV potential of 88,303 kWh per year (179 % of its modelled electricity) are modelled from CBS averages and assumed factors. Canopy within 25 m is 0 % (derived from the modelled mask) and the nearest bus stop is 67 m away (derived from OSM). What the twin does not know: the real gas and electricity use, whether there are already solar panels, the roof orientation and shading, whether the roof is strong enough, who owns it, and if there is any space to plant trees.

**Q16.** The weights are a policy choice, so they should be set by the people who use the twin to make decisions (the municipality together with the housing corporation and residents), not by the person who builds it. The twin should show the weights next to the score, mark the score as "assumed weights" in the provenance, and ideally let the user change them with sliders and see how the ranking changes.

**Q17.** figures_of_record.json stores each number with its unit, class, basis and date, and it is made by the same run as the GeoPackage. The console output is not saved, changes every time I rerun something (like my threshold test) and has no provenance, so a number copied from it can't be traced back later.

## Part 7

**Q18.** Inside the scripts I found the buurtcode BU01530301 in 01_area.py and the GeoPackage name twin_twekkelerveld.gpkg in twin_utils.py. Everything else (CBS figures, bounds, assumptions) is read from area_manifest.json. I also hard-coded the title "Twekkelerveld" in my own layout script. For Aadorp I would change the buurtcode in 01_area.py (better: move it into a small config file or a command line argument), rename the GeoPackage, and rerun 01 to 06 so that the manifest and all downloads are made new. Then I would fill in the licence again.

**Q19.** Of the 33 columns: 6 registered, 0 measured, 14 modelled, 12 derived and 1 assumed. Even the heights are "modelled", because the 3D BAG reconstructs the roofs from the AHN points and is not the laser measurement itself. So most of the table is modelled or derived from other columns and only a small part is official data. A planner can use it to compare buildings and find candidates, but not to make a decision about one building without checking it in the field or getting real data.

**Q20.** I would check the modelled gas use against the open small-consumption data that Enexis publishes every year (gas use per group of addresses in a 6-digit postcode). I would join the buildings to their postcode via the BAG units, add up the modelled gas per postcode group and compare it with the measured value in a scatter plot. A large difference shows where using the CBS buurt average fails, for example in the newer houses from 2008 or in the larger flats.
