const OPEN_METEO_URL =
  "https://api.open-meteo.com/v1/forecast?latitude=52.2276&longitude=6.8714" +
  "&hourly=wind_speed_10m,wind_speed_80m,wind_speed_120m,wind_direction_80m,wind_gusts_10m,precipitation" +
  "&wind_speed_unit=ms&forecast_days=1";

const THREE_DBAG_TILESET =
  "https://3dbag.fsn1.your-objectstorage.com/v20250903/cesium3dtiles/lod22/tileset.json";

const viewer = new Cesium.Viewer("cesiumContainer", {
  imageryProvider: new Cesium.OpenStreetMapImageryProvider({
    url: "https://tile.openstreetmap.org/",
  }),
  baseLayerPicker: false,
  geocoder: false,
  homeButton: true,
  sceneModePicker: false,
  navigationHelpButton: false,
  animation: false,
  timeline: false,
});

// Focus camera on UT/Kennispark -> MST corridor in Enschede
viewer.camera.flyTo({
  destination: Cesium.Cartesian3.fromDegrees(6.8714, 52.2000, 3200.0),
  orientation: {
    heading: Cesium.Math.toRadians(0.0),
    pitch: Cesium.Math.toRadians(-40.0),
    roll: 0.0,
  },
});

// Add UT and MST hubs + reference corridor preview
viewer.entities.add({
  name: "UT / Kennispark Dispatch Hub",
  position: Cesium.Cartesian3.fromDegrees(6.8520, 52.2390, 20),
  point: { pixelSize: 12, color: Cesium.Color.DODGERBLUE },
  label: {
    text: "UT / Kennispark",
    font: "12px sans-serif",
    pixelOffset: new Cesium.Cartesian2(0, -18),
    fillColor: Cesium.Color.WHITE,
    showBackground: true,
  },
});

viewer.entities.add({
  name: "MST Hospital Landing Hub",
  position: Cesium.Cartesian3.fromDegrees(6.8908, 52.2162, 25),
  point: { pixelSize: 12, color: Cesium.Color.LIMEGREEN },
  label: {
    text: "MST Hospital",
    font: "12px sans-serif",
    pixelOffset: new Cesium.Cartesian2(0, -18),
    fillColor: Cesium.Color.WHITE,
    showBackground: true,
  },
});

const helipadZone = viewer.entities.add({
  name: "MST Trauma Helipad Reference Buffer (250 m)",
  position: Cesium.Cartesian3.fromDegrees(6.8908, 52.2162, 75),
  cylinder: {
    length: 150.0,
    topRadius: 250.0,
    bottomRadius: 250.0,
    material: Cesium.Color.RED.withAlpha(0.18),
    outline: true,
    outlineColor: Cesium.Color.RED,
  },
});

let buildingsTileset = null;
async function load3DBAG() {
  try {
    buildingsTileset = await Cesium.Cesium3DTileset.fromUrl(THREE_DBAG_TILESET);
    viewer.scene.primitives.add(buildingsTileset);
  } catch (err) {
    console.warn("3DBAG 3D Tiles could not load:", err);
  }
}
load3DBAG();

async function refreshWeather() {
  const banner = document.getElementById("weather-banner");
  const badge = document.getElementById("status-badge");
  const limit = parseFloat(document.getElementById("drone-select").value);

  try {
    const res = await fetch(OPEN_METEO_URL);
    const data = await res.json();
    const h = data.hourly;
    const idx = new Date().getUTCHours();
    const w10 = h.wind_speed_10m[idx];
    const w80 = h.wind_speed_80m[idx];
    const gusts = h.wind_gusts_10m[idx];
    const dir80 = h.wind_direction_80m[idx];
    const precip = h.precipitation[idx];

    banner.textContent = `Open-Meteo Live: 10m ${w10} m/s | 80m ${w80} m/s (${dir80} deg) | Gusts ${gusts} m/s | Precip ${precip} mm`;
    if (gusts > limit) {
      badge.textContent = "WEATHER HOLD";
      badge.className = "badge hold";
    } else {
      badge.textContent = "FLIGHT CLEARED";
      badge.className = "badge cleared";
    }
  } catch (err) {
    banner.textContent = "Weather feed offline (check network / CORS)";
  }
}

document.getElementById("toggle-helipad").addEventListener("change", (e) => {
  helipadZone.show = e.target.checked;
});
document.getElementById("toggle-3dbag").addEventListener("change", (e) => {
  if (buildingsTileset) buildingsTileset.show = e.target.checked;
});
document.getElementById("drone-select").addEventListener("change", refreshWeather);
document.getElementById("btn-refresh").addEventListener("click", refreshWeather);

refreshWeather();
