const OPEN_METEO_URL =
  "https://api.open-meteo.com/v1/forecast?latitude=52.2276&longitude=6.8714" +
  "&hourly=wind_speed_10m,wind_speed_80m,wind_speed_120m,wind_direction_10m,wind_direction_80m,wind_gusts_10m,precipitation" +
  "&wind_speed_unit=ms&forecast_days=1";

const THREE_DBAG_TILESET =
  "https://3dbag.fsn1.your-objectstorage.com/v20250903/cesium3dtiles/lod22/tileset.json";

function getCartoKey() {
  return window.CARTO_API_KEY || localStorage.getItem("carto_api_key") || "";
}

function makeCartoProvider(stylePath, credit) {
  const key = getCartoKey();
  const suffix = key ? `@2x.png?key=${encodeURIComponent(key)}` : ".png";
  return new Cesium.UrlTemplateImageryProvider({
    url: `https://{s}.basemaps.cartocdn.com/${stylePath}/{z}/{x}/{y}${suffix}`,
    subdomains: ["a", "b", "c", "d"],
    tileWidth: key ? 512 : 256,
    tileHeight: key ? 512 : 256,
    maximumLevel: 19,
    credit,
  });
}

const BASEMAPS = {
  aerial: () =>
    new Cesium.UrlTemplateImageryProvider({
      url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      credit: "Esri World Imagery",
    }),
  dark: () => makeCartoProvider("rastertiles/dark_all", "CARTO Dark Matter / OpenStreetMap"),
  voyager: () => makeCartoProvider("rastertiles/voyager", "CARTO Voyager / OpenStreetMap"),
  osm: () =>
    new Cesium.OpenStreetMapImageryProvider({
      url: "https://tile.openstreetmap.org/",
    }),
};

// Verified real Enschede locations inside the AOI
const PLACES = {
  ut_campus: { name: "Universiteit Twente (Campus)", lon: 6.855285, lat: 52.243744, icon: "assets/hub-ut.svg" },
  kennispark: { name: "Kennispark Twente Station", lon: 6.838600, lat: 52.237500, icon: "assets/hub-ut.svg" },
  mst_hospital: { name: "Medisch Spectrum Twente (MST)", lon: 6.892162, lat: 52.216119, icon: "assets/hub-mst.svg" },
  saxion: { name: "Saxion University (Centrum)", lon: 6.887127, lat: 52.219417, icon: "assets/school.svg" },
  aki_artez: { name: "AKI ArtEZ (Roombeek)", lon: 6.896407, lat: 52.234480, icon: "assets/school.svg" },
  heekpark: { name: "G.J. van Heekpark", lon: 6.882517, lat: 52.227682, icon: "assets/hub-ut.svg" },
};

const HELIPAD = { lon: 6.8914, lat: 52.2153, radiusM: 210, maxAltM: 150 };
const EVENT_NFZ = { lon: 6.8850, lat: 52.2225, radiusM: 220, maxAltM: 140 };
const EHTW_ATZ = { name: "Twente Airport (EHTW) ATZ / RMZ", lon: 6.88917, lat: 52.27583, radiusM: 3250, maxAltM: 670 };
const ALT_LAYERS = [40, 60, 80, 100, 120];
const GEOID_OFFSET_M = 43.4;

const DRONES = {
  avy_aera: {
    name: "Avy Aera VTOL",
    maxWind: 12.5,
    speed: 20.0,
    batteryWh: 260.0,
    hoverWatts: 520.0,
    cruiseWatts: 185.0,
  },
  rigitech_eiger: {
    name: "RigiTech Eiger",
    maxWind: 15.0,
    speed: 24.0,
    batteryWh: 340.0,
    hoverWatts: 620.0,
    cruiseWatts: 220.0,
  },
};

Cesium.Ion.defaultAccessToken = "";

const viewer = new Cesium.Viewer("cesiumContainer", {
  baseLayer: new Cesium.ImageryLayer(BASEMAPS.dark()),
  baseLayerPicker: false,
  geocoder: false,
  homeButton: false,
  sceneModePicker: false,
  navigationHelpButton: false,
  animation: false,
  timeline: false,
  infoBox: false,
  selectionIndicator: true,
  shadows: false,
  msaaSamples: 4,
});

// Crisp directional sunlight so 3DBAG LoD2.2 pitched roofs show sunlit vs shaded facets cleanly
viewer.clock.currentTime = Cesium.JulianDate.fromIso8601("2026-06-15T13:30:00Z");
viewer.clock.shouldAnimate = false;
viewer.scene.globe.enableLighting = false;
viewer.scene.skyAtmosphere.show = true;
viewer.scene.fog.enabled = true;

function flyCorridor3D() {
  // Framed cleanly in the center gap between the left and right glass panels
  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(6.8735, 52.1845, 2900.0),
    orientation: {
      heading: Cesium.Math.toRadians(4.0),
      pitch: Cesium.Math.toRadians(-35.0),
      roll: 0.0,
    },
    duration: 1.0,
  });
}

function flyOverview() {
  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(6.8714, 52.1995, 2950.0),
    orientation: { heading: 0.0, pitch: Cesium.Math.toRadians(-38.0), roll: 0.0 },
    duration: 1.0,
  });
}

flyCorridor3D();

const state = {
  grid: null,
  tallBuildings: [],
  sensitiveZones: [],
  treeCanopies: [],
  roadGraph: null,
  roadAdj: null,
  origin: { ...PLACES.ut_campus },
  dest: { ...PLACES.mst_hospital },
  pickMode: null, // "origin" | "dest" | "nfz" | null
  customNfzs: [],
  activeBasemap: "dark",
  hourlyWeather: null,
  forecastHourIdx: new Date().getUTCHours(),
  forecastPlaying: false,
  forecastTimer: null,
  weather: { w10: 5.0, w80: 7.5, w120: 9.0, dir80: 255, gusts: 9.8, precip: 0.0, source: "loading", timeStr: "" },
  lastRouteGeoJSON: null,
  currentRoute: null,
  currentRoadRoute: null,
  isPlaying: false,
  animProgress: 0,
  animLastTs: 0,
  animHandle: null,
  cameraMode: "corridor",
};

const layerGroups = {
  riskImageryLayer: null,
  hubEntities: [],
  wakeEntities: [],
  treeEntities: [],
  schoolEntities: [],
  highlightEntities: [],
  customNfzEntities: [],
  routeEntity: null,
  wallEntity: null,
  compareEntity: null,
  roadEntity: null,
  helipadEntity: null,
  heliEntity: null,
  eventNfzEntity: null,
  ehtwEntity: null,
  droneEntity: null,
  droneShadowEntity: null,
  tetherEntity: null,
  ambulanceEntity: null,
  windCollection: null,
  tileset: null,
};

const windParticles = [];

function haversineM(lon1, lat1, lon2, lat2) {
  const R = 6371000;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dp = ((lat2 - lat1) * Math.PI) / 180;
  const dl = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function bearingDeg(lon1, lat1, lon2, lat2) {
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dl = ((lon2 - lon1) * Math.PI) / 180;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function cellCenter(r, c) {
  const b = state.grid.wgs84_bounds;
  const lon = b.min_lon + ((c + 0.5) / state.grid.cols) * (b.max_lon - b.min_lon);
  const lat = b.max_lat - ((r + 0.5) / state.grid.rows) * (b.max_lat - b.min_lat);
  return [lon, lat];
}

function lonLatToCell(lon, lat) {
  const b = state.grid.wgs84_bounds;
  const c = Math.max(0, Math.min(state.grid.cols - 1, Math.floor(((lon - b.min_lon) / (b.max_lon - b.min_lon)) * state.grid.cols)));
  const r = Math.max(0, Math.min(state.grid.rows - 1, Math.floor(((b.max_lat - lat) / (b.max_lat - b.min_lat)) * state.grid.rows)));
  return [r, c];
}

function sampleGroundNap(lon, lat) {
  if (!state.grid) return 35.0;
  const g = state.grid;
  const b = g.wgs84_bounds;
  const fx = Math.max(0, Math.min(g.cols - 1.001, ((lon - b.min_lon) / (b.max_lon - b.min_lon)) * (g.cols - 1)));
  const fy = Math.max(0, Math.min(g.rows - 1.001, ((b.max_lat - lat) / (b.max_lat - b.min_lat)) * (g.rows - 1)));
  const c0 = Math.floor(fx), r0 = Math.floor(fy);
  const tx = fx - c0, ty = fy - r0;
  const v00 = g.ground_m[r0 * g.cols + c0];
  const v10 = g.ground_m[r0 * g.cols + c0 + 1];
  const v01 = g.ground_m[(r0 + 1) * g.cols + c0];
  const v11 = g.ground_m[(r0 + 1) * g.cols + c0 + 1];
  return (v00 * (1 - tx) + v10 * tx) * (1 - ty) + (v01 * (1 - tx) + v11 * tx) * ty;
}

function sampleObstacleAgl(lon, lat) {
  if (!state.grid) return 10.0;
  const [r, c] = lonLatToCell(lon, lat);
  return state.grid.max_obs_m[r * state.grid.cols + c];
}

function createAHNTerrainProvider() {
  const width = 32, height = 32;
  const tilingScheme = new Cesium.GeographicTilingScheme();
  return new Cesium.CustomHeightmapTerrainProvider({
    width,
    height,
    tilingScheme,
    callback(x, y, level) {
      const rect = tilingScheme.tileXYToRectangle(x, y, level);
      const heights = new Float32Array(width * height);
      for (let r = 0; r < height; r++) {
        const lat = Cesium.Math.toDegrees(rect.north - (r / (height - 1)) * (rect.north - rect.south));
        for (let c = 0; c < width; c++) {
          const lon = Cesium.Math.toDegrees(rect.west + (c / (width - 1)) * (rect.east - rect.west));
          heights[r * width + c] = sampleGroundNap(lon, lat) + GEOID_OFFSET_M;
        }
      }
      return heights;
    },
  });
}

function applyTilesetStyle(basemapKey) {
  if (!layerGroups.tileset) return;
  if (basemapKey === "dark") {
    layerGroups.tileset.style = new Cesium.Cesium3DTileStyle({
      color: {
        conditions: [
          ["${b3_h_nok} === undefined || ${b3_h_nok} === null || ${b3_h_maaiveld} === undefined || ${b3_h_maaiveld} === null", "color('#334155', 0.88)"],
          ["(${b3_h_nok} - ${b3_h_maaiveld}) >= 22", "color('#38bdf8', 0.90)"],
          ["(${b3_h_nok} - ${b3_h_maaiveld}) >= 12", "color('#1e40af', 0.86)"],
          ["true", "color('#1e293b', 0.86)"],
        ],
      },
    });
  } else {
    // Crisp bright architectural palette on aerial & clean maps so soft sun shadows highlight LoD2.2 roofs
    layerGroups.tileset.style = new Cesium.Cesium3DTileStyle({
      color: {
        conditions: [
          ["${b3_h_nok} === undefined || ${b3_h_nok} === null || ${b3_h_maaiveld} === undefined || ${b3_h_maaiveld} === null", "color('#f8fafc', 0.94)"],
          ["(${b3_h_nok} - ${b3_h_maaiveld}) >= 22", "color('#e0f2fe', 0.96)"],
          ["(${b3_h_nok} - ${b3_h_maaiveld}) >= 12", "color('#f1f5f9', 0.94)"],
          ["true", "color('#ffffff', 0.92)"],
        ],
      },
    });
  }
}

function switchBasemap(key) {
  if (!BASEMAPS[key]) return;
  state.activeBasemap = key;
  const riskShow = layerGroups.riskImageryLayer ? layerGroups.riskImageryLayer.show : false;
  const riskProvider = layerGroups.riskImageryLayer ? layerGroups.riskImageryLayer.imageryProvider : null;

  viewer.imageryLayers.removeAll(false);
  viewer.imageryLayers.addImageryProvider(BASEMAPS[key]());

  if (riskProvider) {
    layerGroups.riskImageryLayer = viewer.imageryLayers.addImageryProvider(riskProvider);
    layerGroups.riskImageryLayer.show = riskShow;
    layerGroups.riskImageryLayer.alpha = key === "aerial" ? 0.48 : 0.75;
  }
  applyTilesetStyle(key);

  document.querySelectorAll(".basemap-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.map === key);
  });
}

function renderEndpointsAndHazards() {
  layerGroups.hubEntities.forEach((e) => viewer.entities.remove(e));
  layerGroups.hubEntities = [];

  [
    { pt: state.origin, tag: "ORIGIN", color: Cesium.Color.DODGERBLUE, icon: "assets/hub-ut.svg" },
    { pt: state.dest, tag: "DEST", color: Cesium.Color.LIMEGREEN, icon: "assets/hub-mst.svg" },
  ].forEach(({ pt, tag, color, icon }) => {
    const gEllip = sampleGroundNap(pt.lon, pt.lat) + GEOID_OFFSET_M;
    const obsH = sampleObstacleAgl(pt.lon, pt.lat);
    const ent = viewer.entities.add({
      name: `${tag}: ${pt.name}`,
      position: Cesium.Cartesian3.fromDegrees(pt.lon, pt.lat, gEllip + Math.max(8, obsH * 0.5) + 4),
      billboard: {
        image: icon,
        width: 34,
        height: 42,
        verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
      ellipse: {
        semiMajorAxis: 30,
        semiMinorAxis: 30,
        height: gEllip + 0.8,
        material: color.withAlpha(0.24),
        outline: true,
        outlineColor: color,
      },
      label: {
        text: pt.name,
        font: "600 11.5px sans-serif",
        pixelOffset: new Cesium.Cartesian2(0, -56),
        fillColor: Cesium.Color.WHITE,
        showBackground: true,
        backgroundColor: Cesium.Color.fromCssColorString("#0b1120").withAlpha(0.86),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
    layerGroups.hubEntities.push(ent);
  });

  if (layerGroups.helipadEntity) viewer.entities.remove(layerGroups.helipadEntity);
  const heliG = sampleGroundNap(HELIPAD.lon, HELIPAD.lat) + GEOID_OFFSET_M;
  layerGroups.helipadEntity = viewer.entities.add({
    name: "MST Trauma Helipad Exclusion (210 m)",
    show: document.getElementById("toggle-helipad").checked,
    position: Cesium.Cartesian3.fromDegrees(HELIPAD.lon, HELIPAD.lat, heliG + HELIPAD.maxAltM * 0.5),
    cylinder: {
      length: HELIPAD.maxAltM,
      topRadius: HELIPAD.radiusM,
      bottomRadius: HELIPAD.radiusM,
      material: Cesium.Color.RED.withAlpha(0.14),
      outline: true,
      outlineColor: Cesium.Color.RED.withAlpha(0.8),
    },
  });

  if (layerGroups.heliEntity) viewer.entities.remove(layerGroups.heliEntity);
  layerGroups.heliEntity = viewer.entities.add({
    name: "MST Trauma Helicopter (Active)",
    show: document.getElementById("toggle-helipad").checked,
    position: Cesium.Cartesian3.fromDegrees(HELIPAD.lon, HELIPAD.lat, heliG + 95),
    billboard: {
      image: "assets/helicopter.svg",
      width: 38,
      height: 38,
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    },
    label: {
      text: "Trauma Heli",
      font: "600 10px sans-serif",
      pixelOffset: new Cesium.Cartesian2(0, -24),
      fillColor: Cesium.Color.WHITE,
      showBackground: true,
      backgroundColor: Cesium.Color.CRIMSON.withAlpha(0.85),
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    },
  });

  if (layerGroups.eventNfzEntity) viewer.entities.remove(layerGroups.eventNfzEntity);
  const evG = sampleGroundNap(EVENT_NFZ.lon, EVENT_NFZ.lat) + GEOID_OFFSET_M;
  layerGroups.eventNfzEntity = viewer.entities.add({
    name: "Stationsplein Event No-Fly Zone",
    position: Cesium.Cartesian3.fromDegrees(EVENT_NFZ.lon, EVENT_NFZ.lat, evG + EVENT_NFZ.maxAltM * 0.5),
    show: document.getElementById("toggle-event-nfz").checked,
    cylinder: {
      length: EVENT_NFZ.maxAltM,
      topRadius: EVENT_NFZ.radiusM,
      bottomRadius: EVENT_NFZ.radiusM,
      material: Cesium.Color.CRIMSON.withAlpha(0.18),
      outline: true,
      outlineColor: Cesium.Color.CRIMSON,
    },
  });

  if (layerGroups.ehtwEntity) viewer.entities.remove(layerGroups.ehtwEntity);
  const ehtwEdgeLat = 52.2466;
  const ehtwG = sampleGroundNap(EHTW_ATZ.lon, ehtwEdgeLat) + GEOID_OFFSET_M;
  layerGroups.ehtwEntity = viewer.entities.add({
    name: `${EHTW_ATZ.name} (GND-670m)`,
    position: Cesium.Cartesian3.fromDegrees(EHTW_ATZ.lon, EHTW_ATZ.lat, ehtwG + 140),
    show: document.getElementById("toggle-ehtw").checked,
    cylinder: {
      length: 280,
      topRadius: EHTW_ATZ.radiusM,
      bottomRadius: EHTW_ATZ.radiusM,
      material: Cesium.Color.fromCssColorString("#f59e0b").withAlpha(0.08),
      outline: true,
      outlineColor: Cesium.Color.fromCssColorString("#fbbf24").withAlpha(0.8),
      numberOfVerticalLines: 24,
      slices: 96,
    },
  });
}

function buildSmoothRiskHeatmap() {
  if (!state.grid) return;
  const g = state.grid;
  const rawCanvas = document.createElement("canvas");
  rawCanvas.width = g.cols;
  rawCanvas.height = g.rows;
  const rctx = rawCanvas.getContext("2d");
  const imgData = rctx.createImageData(g.cols, g.rows);

  for (let r = 0; r < g.rows; r++) {
    for (let c = 0; c < g.cols; c++) {
      const val = g.risk[r * g.cols + c];
      const p = (r * g.cols + c) * 4;
      let red, grn, blu, alp;
      if (val < 2.2) {
        red = 34; grn = 197; blu = 94; alp = 70;
      } else if (val < 5.5) {
        const t = (val - 2.2) / 3.3;
        red = Math.round(234 + t * 15);
        grn = Math.round(179 - t * 64);
        blu = 8;
        alp = 90;
      } else {
        const t = Math.min(1, (val - 5.5) / 4.5);
        red = 239;
        grn = Math.round(68 - t * 40);
        blu = 68;
        alp = Math.round(120 + t * 50);
      }
      imgData.data[p] = red;
      imgData.data[p + 1] = grn;
      imgData.data[p + 2] = blu;
      imgData.data[p + 3] = alp;
    }
  }
  rctx.putImageData(imgData, 0, 0);

  const smoothCanvas = document.createElement("canvas");
  smoothCanvas.width = g.cols * 4;
  smoothCanvas.height = g.rows * 4;
  const sctx = smoothCanvas.getContext("2d");
  sctx.imageSmoothingEnabled = true;
  sctx.drawImage(rawCanvas, 0, 0, smoothCanvas.width, smoothCanvas.height);

  const b = g.wgs84_bounds;
  const provider = new Cesium.SingleTileImageryProvider({
    url: smoothCanvas.toDataURL("image/png"),
    rectangle: Cesium.Rectangle.fromDegrees(b.min_lon, b.min_lat, b.max_lon, b.max_lat),
    tileWidth: smoothCanvas.width,
    tileHeight: smoothCanvas.height,
  });

  if (layerGroups.riskImageryLayer) {
    viewer.imageryLayers.remove(layerGroups.riskImageryLayer, true);
  }
  layerGroups.riskImageryLayer = viewer.imageryLayers.addImageryProvider(provider);
  layerGroups.riskImageryLayer.show = document.getElementById("toggle-risk-grid").checked;
  layerGroups.riskImageryLayer.alpha = state.activeBasemap === "aerial" ? 0.48 : 0.75;
}

function buildSensitiveMarkers() {
  viewer.entities.suspendEvents();
  try {
    state.sensitiveZones.forEach((z) => {
      const iconPath = z.category === "hospital" ? "assets/hospital.svg" : "assets/school.svg";
      const gEllip = sampleGroundNap(z.lon, z.lat) + GEOID_OFFSET_M;
      const ent = viewer.entities.add({
        name: `${z.name} (${z.category})`,
        position: Cesium.Cartesian3.fromDegrees(z.lon, z.lat, gEllip + 18),
        show: false,
        billboard: {
          image: iconPath,
          width: 22,
          height: 22,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
        label: {
          text: z.name,
          font: "10.5px sans-serif",
          pixelOffset: new Cesium.Cartesian2(0, -18),
          fillColor: Cesium.Color.WHITE,
          showBackground: true,
          backgroundColor: Cesium.Color.BLACK.withAlpha(0.75),
          distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 2200),
        },
      });
      layerGroups.schoolEntities.push(ent);
    });
  } finally {
    viewer.entities.resumeEvents();
  }
}

function buildTreeCanopyLayer() {
  if (!state.treeCanopies.length) return;
  viewer.entities.suspendEvents();
  try {
    const canopyMat = Cesium.Color.fromCssColorString("#16a34a").withAlpha(0.68);
    const showTrees = document.getElementById("toggle-trees").checked;
    state.treeCanopies.forEach((t) => {
      const crownR = Math.max(6.0, t.radius_m || 8.0);
      const crownH = Math.max(4.0, (t.height_m || 10.0) * 0.48);
      const centerAlt = (t.ground_m || 35.0) + GEOID_OFFSET_M + (t.height_m || 10.0) * 0.52;
      const ent = viewer.entities.add({
        name: `AHN Tree Canopy (${t.height_m} m)`,
        show: showTrees,
        position: Cesium.Cartesian3.fromDegrees(t.lon, t.lat, centerAlt),
        ellipsoid: {
          radii: new Cesium.Cartesian3(crownR, crownR, crownH),
          slicePartitions: 8,
          stackPartitions: 6,
          material: canopyMat,
        },
      });
      layerGroups.treeEntities.push(ent);
    });
  } finally {
    viewer.entities.resumeEvents();
  }
}

function clearHighlights() {
  layerGroups.highlightEntities.forEach((e) => viewer.entities.remove(e));
  layerGroups.highlightEntities = [];
}

function highlightPoint(lon, lat, labelText, colorHex = "#38bdf8", radiusM = 65) {
  const gEllip = sampleGroundNap(lon, lat) + GEOID_OFFSET_M;
  const col = Cesium.Color.fromCssColorString(colorHex);
  const ent = viewer.entities.add({
    position: Cesium.Cartesian3.fromDegrees(lon, lat, gEllip + 18),
    ellipse: {
      semiMajorAxis: radiusM,
      semiMinorAxis: radiusM,
      height: gEllip + 1.5,
      material: col.withAlpha(0.24),
      outline: true,
      outlineColor: col,
    },
    label: {
      text: labelText,
      font: "600 10.5px sans-serif",
      pixelOffset: new Cesium.Cartesian2(0, -16),
      fillColor: Cesium.Color.WHITE,
      showBackground: true,
      backgroundColor: Cesium.Color.fromCssColorString("#0f172a").withAlpha(0.9),
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    },
  });
  layerGroups.highlightEntities.push(ent);
}

function runSpatialAssistant(rawQuery) {
  const q = (rawQuery || "").trim();
  const ansBox = document.getElementById("ai-answer-box");
  if (!q) return;
  const ql = q.toLowerCase();
  clearHighlights();

  const droneId = document.getElementById("drone-select").value;
  const drone = DRONES[droneId];

  // 1. Check for simulate wind / gust command
  const simMatch = ql.match(/(\d+(?:\.\d+)?)\s*m\/?s/);
  if (ql.includes("simulate") || ql.includes("storm") || ql.includes("gust")) {
    if (ql.includes("clear") || ql.includes("normal") || ql.includes("reset")) {
      applyPreset("clear");
      ansBox.textContent = "Cleared gust simulation and switched back to live Open-Meteo telemetry.";
      return;
    }
    const targetMs = simMatch ? Math.max(4, Math.min(18, parseFloat(simMatch[1]))) : 14.0;
    document.getElementById("toggle-gust-sim").checked = true;
    document.getElementById("gust-slider").value = String(targetMs);
    document.getElementById("gust-slider-val").textContent = `${targetMs.toFixed(1)} m/s`;
    document.getElementById("gust-slider-wrap").classList.remove("hidden");
    updateUIAndRender();
    const status = targetMs > drone.maxWind ? `WEATHER HOLD (exceeds ${drone.maxWind} m/s limit)` : `CLEARED (${drone.name} max ${drone.maxWind} m/s)`;
    ansBox.textContent = `Simulated gusts at ${targetMs.toFixed(1)} m/s -> ${status}. Ambulance baseline remains ${document.getElementById("metric-road-time").textContent}.`;
    return;
  }

  // 2. Check for route request between known Enschede hubs
  const placeAliases = [
    ["ut", "ut_campus"], ["university", "ut_campus"], ["universiteit", "ut_campus"],
    ["kennispark", "kennispark"], ["station", "kennispark"],
    ["mst", "mst_hospital"], ["hospital", "mst_hospital"],
    ["saxion", "saxion"],
    ["aki", "aki_artez"], ["artez", "aki_artez"], ["roombeek", "aki_artez"],
    ["heek", "heekpark"], ["heekpark", "heekpark"],
  ];
  const matchedKeys = [];
  placeAliases.forEach(([alias, key]) => {
    const pos = ql.indexOf(alias);
    if (pos !== -1 && !matchedKeys.some((m) => m.key === key)) {
      matchedKeys.push({ key, pos });
    }
  });
  matchedKeys.sort((a, b) => a.pos - b.pos);
  if (matchedKeys.length >= 2 && (ql.includes("to") || ql.includes("fly") || ql.includes("route"))) {
    const oKey = matchedKeys[0].key;
    const dKey = matchedKeys[1].key;
    if (oKey !== dKey) {
      state.origin = { ...PLACES[oKey] };
      state.dest = { ...PLACES[dKey] };
      document.getElementById("origin-select").value = oKey;
      document.getElementById("dest-select").value = dKey;
      updateUIAndRender();
      const rt = document.getElementById("metric-flight-time").textContent;
      const saved = document.getElementById("metric-time-saved").textContent;
      ansBox.textContent = `Routed ${state.origin.name} -> ${state.dest.name}. Drone ETA: ${rt} (${saved}).`;
      return;
    }
  }

  // 3. Check for schools / hospitals near corridor
  if (ql.includes("school") || ql.includes("hospital") || ql.includes("sensitive")) {
    const pts = state.currentRoute ? state.currentRoute.points : [];
    if (!pts.length || !state.sensitiveZones.length) {
      ansBox.textContent = "Corridor or OSM sensitive zones not yet ready.";
      return;
    }
    const scored = state.sensitiveZones.map((z) => {
      let minD = 1e9;
      for (let i = 0; i < pts.length; i++) {
        const d = haversineM(z.lon, z.lat, pts[i].lon, pts[i].lat);
        if (d < minD) minD = d;
      }
      return { ...z, minD };
    }).sort((a, b) => a.minD - b.minD);

    const top = scored.slice(0, 4);
    document.getElementById("toggle-schools").checked = true;
    layerGroups.schoolEntities.forEach((e) => { e.show = true; });
    top.forEach((z) => highlightPoint(z.lon, z.lat, `${z.name} (${Math.round(z.minD)} m)`, "#fb923c", 70));
    ansBox.textContent =
      `Nearest OSM sensitive sites to the 3D corridor: ` +
      top.map((z) => `${z.name} (${Math.round(z.minD)} m)`).join("; ") +
      `. All SORA school zones receive elevated ground-risk weighting (9-10/10).`;
    return;
  }

  // 4. Check for forecast / wind / +Nh queries
  const plusH = ql.match(/\+(\d+)\s*h/);
  const clockH = ql.match(/\b(\d{1,2}):00\b/);
  if (ql.includes("safe") || ql.includes("forecast") || ql.includes("wind") || ql.includes("hour") || plusH || clockH) {
    if (!state.hourlyWeather || !state.hourlyWeather.wind_gusts_10m) {
      ansBox.textContent = "Hourly forecast telemetry is not loaded yet.";
      return;
    }
    const gustsArr = state.hourlyWeather.wind_gusts_10m;
    const timesArr = state.hourlyWeather.time;
    if (plusH || clockH) {
      const targetIdx = plusH
        ? (state.forecastHourIdx + parseInt(plusH[1], 10)) % gustsArr.length
        : Math.max(0, Math.min(gustsArr.length - 1, parseInt(clockH[1], 10)));
      applyForecastHour(targetIdx, true);
      const gVal = gustsArr[targetIdx];
      const ok = gVal <= drone.maxWind;
      ansBox.textContent = `Jumped to ${timesArr[targetIdx].slice(11, 16)} UTC: gusts ${gVal.toFixed(1)} m/s -> ${ok ? "CLEARED" : "WEATHER HOLD"} for ${drone.name} (limit ${drone.maxWind} m/s).`;
      return;
    }
    let minG = 999, minIdx = 0, maxG = -1, maxIdx = 0, clearedCount = 0;
    gustsArr.forEach((gv, idx) => {
      if (gv <= drone.maxWind) clearedCount++;
      if (gv < minG) { minG = gv; minIdx = idx; }
      if (gv > maxG) { maxG = gv; maxIdx = idx; }
    });
    ansBox.textContent =
      `Next 24h for ${drone.name}: ${clearedCount}/24h flyable (<= ${drone.maxWind} m/s). ` +
      `Calmest at ${timesArr[minIdx].slice(11, 16)} UTC (${minG.toFixed(1)} m/s); peak gusts at ${timesArr[maxIdx].slice(11, 16)} UTC (${maxG.toFixed(1)} m/s).`;
    return;
  }

  // 5. Check for tall buildings / towers
  if (ql.includes("tower") || ql.includes("tall") || ql.includes("building") || ql.includes("wake")) {
    const hMatch = ql.match(/(\d+)\s*m/);
    const minH = hMatch ? parseFloat(hMatch[1]) : 26.0;
    const matches = state.tallBuildings.filter((b) => b.height_m >= minH);
    const top = matches.slice(0, 5);
    top.forEach((b) => {
      const fn = b.func && b.func !== "overig" ? ` [${b.func.split(",")[0]}]` : "";
      highlightPoint(b.lon, b.lat, `${b.height_m} m${fn}`, "#fb923c", 45);
    });
    ansBox.textContent =
      `Found ${matches.length} 3DBAG buildings >= ${minH} m AGL in the corridor AOI. ` +
      (top.length ? `Tallest highlighted: ${top.map((b) => `${b.height_m} m`).join(", ")}.` : "Try lowering threshold (e.g. 22 m).");
    return;
  }

  // 6. Check for EHTW / airspace / helipad / SORA / trees
  if (ql.includes("ehtw") || ql.includes("airport") || ql.includes("helipad") || ql.includes("airspace") || ql.includes("sora") || ql.includes("tree")) {
    const ehtwOn = document.getElementById("toggle-ehtw").checked;
    const heliOn = document.getElementById("toggle-helipad").checked;
    const hr = document.getElementById("m-highrisk").textContent;
    const sora = document.getElementById("m-sora").textContent;
    ansBox.textContent =
      `Airspace & Twin Summary: EHTW ATZ (${ehtwOn ? "ON" : "OFF"}, north boundary), MST Helipad (${heliOn ? "ON" : "OFF"}, 210 m), ` +
      `${state.treeCanopies.length} AHN 3D tree canopy clusters loaded. Active route SORA class: ${sora} (${hr} high-risk overflight).`;
    return;
  }

  ansBox.textContent =
    "Supported queries: \"Schools near route\", \"Safe at +6h?\", \"Simulate 14 m/s\", \"Towers >= 30 m\", \"EHTW airspace\", or \"Fly Saxion to MST\".";
}

function syncServiceLinks() {
  const fBase = (document.getElementById("api-fastapi-url").value || "http://localhost:8000").replace(/\/+$/, "");
  const pBase = (document.getElementById("api-pygeoapi-url").value || "http://localhost:5000").replace(/\/+$/, "");
  document.getElementById("lnk-fastapi-docs").href = `${fBase}/docs`;
  document.getElementById("lnk-fastapi-weather").href = `${fBase}/api/weather/live`;
  document.getElementById("lnk-pygeoapi-col").href = `${pBase}/collections?f=json`;
}

async function checkBackendServices() {
  syncServiceLinks();
  const fBase = (document.getElementById("api-fastapi-url").value || "http://localhost:8000").replace(/\/+$/, "");
  const pBase = (document.getElementById("api-pygeoapi-url").value || "http://localhost:5000").replace(/\/+$/, "");
  const pill = document.getElementById("service-status-pill");
  const ansBox = document.getElementById("ai-answer-box");
  pill.textContent = "Checking...";
  pill.className = "svc-pill idle";

  let fOk = false;
  let pOk = false;
  let pCols = 0;
  try {
    const r = await fetchWithTimeout(`${fBase}/health`, 1800);
    fOk = r.ok;
  } catch (_) {}
  try {
    const r = await fetchWithTimeout(`${pBase}/collections?f=json`, 1800);
    if (r.ok) {
      const d = await r.json();
      pOk = true;
      pCols = (d.collections || []).length;
    }
  } catch (_) {}

  if (fOk && pOk) {
    pill.textContent = "Both Online";
    pill.className = "svc-pill ok";
    ansBox.textContent = `FastAPI online at ${fBase} and pygeoapi online at ${pBase} (${pCols} OGC collections).`;
  } else if (fOk || pOk) {
    pill.textContent = fOk ? "FastAPI Only" : "pygeoapi Only";
    pill.className = "svc-pill warn";
    ansBox.textContent = `Partial backend connectivity: FastAPI=${fOk ? "OK" : "offline"}, pygeoapi=${pOk ? "OK" : "offline"}. Client-side twin engine stays active.`;
  } else {
    pill.textContent = "Static Mode";
    pill.className = "svc-pill idle";
    ansBox.textContent = "Local Docker backends (FastAPI :8000, pygeoapi :5000) not reachable; running in full browser edge-compute mode with live Open-Meteo & 3DBAG.";
  }
}

class MinHeap {
  constructor() { this.a = []; }
  push(item) {
    this.a.push(item);
    let i = this.a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.a[p][0] <= this.a[i][0]) break;
      [this.a[p], this.a[i]] = [this.a[i], this.a[p]];
      i = p;
    }
  }
  pop() {
    const top = this.a[0];
    const last = this.a.pop();
    if (this.a.length > 0) {
      this.a[0] = last;
      let i = 0;
      while (true) {
        let s = i;
        const l = 2 * i + 1, r = 2 * i + 2;
        if (l < this.a.length && this.a[l][0] < this.a[s][0]) s = l;
        if (r < this.a.length && this.a[r][0] < this.a[s][0]) s = r;
        if (s === i) break;
        [this.a[i], this.a[s]] = [this.a[s], this.a[i]];
        i = s;
      }
    }
    return top;
  }
  get size() { return this.a.length; }
}

// Dynamic client-side Dijkstra road ambulance solver between any two Enschede locations
function computeRoadRoute(origin, dest) {
  if (!state.roadGraph || !state.roadAdj) return null;
  const nodes = state.roadGraph.nodes;
  const adj = state.roadAdj;

  function nearestNode(lon, lat) {
    let bestIdx = 0, bestD = 1e12;
    for (let i = 0; i < nodes.length; i++) {
      const d = (nodes[i][0] - lon) ** 2 + (nodes[i][1] - lat) ** 2;
      if (d < bestD) { bestD = d; bestIdx = i; }
    }
    return bestIdx;
  }

  const s = nearestNode(origin.lon, origin.lat);
  const t = nearestNode(dest.lon, dest.lat);
  const dist = new Float32Array(nodes.length).fill(1e12);
  const prev = new Int32Array(nodes.length).fill(-1);
  const closed = new Uint8Array(nodes.length);

  dist[s] = 0;
  const pq = new MinHeap();
  pq.push([0, s]);

  while (pq.size > 0) {
    const [, u] = pq.pop();
    if (u === t) break;
    if (closed[u]) continue;
    closed[u] = 1;

    const nbrs = adj[u];
    for (let i = 0; i < nbrs.length; i++) {
      const [v, w] = nbrs[i];
      if (closed[v]) continue;
      const nd = dist[u] + w;
      if (nd < dist[v]) {
        dist[v] = nd;
        prev[v] = u;
        pq.push([nd, v]);
      }
    }
  }

  if (prev[t] === -1 && s !== t) {
    const straightKm = (haversineM(origin.lon, origin.lat, dest.lon, dest.lat) * 1.35) / 1000;
    return {
      distance_km: Number(straightKm.toFixed(2)),
      eta_seconds: Math.round((straightKm / 30) * 3600 + 140),
      coordinates: [[origin.lon, origin.lat], [dest.lon, dest.lat]],
    };
  }

  const coords = [];
  let cur = t;
  while (cur !== -1) {
    coords.push(nodes[cur]);
    if (cur === s) break;
    cur = prev[cur];
  }
  coords.reverse();
  const km = dist[t] / 1000.0;
  const etaSec = Math.round((km / 30.0) * 3600 + 140);
  return { distance_km: Number(km.toFixed(2)), eta_seconds: etaSec, coordinates: coords };
}

function getActiveWind() {
  const override = document.getElementById("toggle-gust-sim").checked;
  const gusts = override ? parseFloat(document.getElementById("gust-slider").value) : state.weather.gusts;
  const dir80 = override ? parseFloat(document.getElementById("dir-slider").value) : state.weather.dir80;
  const w80 = override ? Math.max(2.0, gusts * 0.72) : state.weather.w80;
  const w10 = override ? w80 * 0.68 : state.weather.w10;
  const w120 = override ? w80 * 1.15 : state.weather.w120;
  return { gusts, dir80, w10, w80, w120, override };
}

function getWindAtAlt(agl, wind) {
  if (agl <= 10) return wind.w10;
  if (agl <= 80) return wind.w10 + ((agl - 10) / 70.0) * (wind.w80 - wind.w10);
  return wind.w80 + ((Math.min(120, agl) - 80) / 40.0) * (wind.w120 - wind.w80);
}

function computeWakeZones(wind) {
  layerGroups.wakeEntities.forEach((e) => viewer.entities.remove(e));
  layerGroups.wakeEntities = [];
  if (wind.w80 < 3.5) return [];

  const downwindRad = ((wind.dir80 + 180) % 360) * (Math.PI / 180);
  const showWakes = document.getElementById("toggle-wakes").checked;
  const windScale = Math.min(1.4, wind.w80 / 8.0);
  const wakeBoxes = [];

  viewer.entities.suspendEvents();
  try {
    state.tallBuildings.slice(0, 35).forEach((b) => {
      const wakeLenM = Math.min(200, b.height_m * 2.4 * windScale);
      const dx = Math.sin(downwindRad) * (wakeLenM * 0.55);
      const dy = Math.cos(downwindRad) * (wakeLenM * 0.55);
      const wLon = b.lon + dx / (111320 * Math.cos((b.lat * Math.PI) / 180));
      const wLat = b.lat + dy / 110540;
      const topAlt = b.height_m + 18;
      const baseEllip = b.ground_m + GEOID_OFFSET_M;

      wakeBoxes.push({ lon: wLon, lat: wLat, radiusM: wakeLenM * 0.45, maxAltM: topAlt });

      const ent = viewer.entities.add({
        name: `Downwind Wake Zone (${b.height_m} m tower)`,
        show: showWakes,
        position: Cesium.Cartesian3.fromDegrees(wLon, wLat, baseEllip + topAlt * 0.5),
        orientation: Cesium.Transforms.headingPitchRollQuaternion(
          Cesium.Cartesian3.fromDegrees(wLon, wLat, baseEllip),
          new Cesium.HeadingPitchRoll(downwindRad, 0, 0)
        ),
        box: {
          dimensions: new Cesium.Cartesian3(36, wakeLenM, topAlt),
          material: Cesium.Color.ORANGE.withAlpha(0.28),
          outline: true,
          outlineColor: Cesium.Color.DARKORANGE.withAlpha(0.85),
        },
      });
      layerGroups.wakeEntities.push(ent);
    });
  } finally {
    viewer.entities.resumeEvents();
  }
  return wakeBoxes;
}

function isPointClear(lon, lat, agl, origin, dest, wakeBoxes, helipadOn, eventNfzOn) {
  const nearOrigin = haversineM(lon, lat, origin.lon, origin.lat) < 115;
  const nearDest = haversineM(lon, lat, dest.lon, dest.lat) < 115;
  const ehtwEl = document.getElementById("toggle-ehtw");
  const ehtwOn = ehtwEl ? ehtwEl.checked : false;
  if (!nearOrigin && !nearDest) {
    if (agl < sampleObstacleAgl(lon, lat) + 15.0) return false;
    if (helipadOn && haversineM(lon, lat, HELIPAD.lon, HELIPAD.lat) < HELIPAD.radiusM && agl <= HELIPAD.maxAltM) {
      return false;
    }
    if (ehtwOn && haversineM(lon, lat, EHTW_ATZ.lon, EHTW_ATZ.lat) < EHTW_ATZ.radiusM && agl <= EHTW_ATZ.maxAltM) {
      return false;
    }
  }
  if (eventNfzOn && haversineM(lon, lat, EVENT_NFZ.lon, EVENT_NFZ.lat) < EVENT_NFZ.radiusM && agl <= EVENT_NFZ.maxAltM) {
    return false;
  }
  for (let i = 0; i < state.customNfzs.length; i++) {
    const z = state.customNfzs[i];
    if (!nearOrigin && !nearDest && haversineM(lon, lat, z.lon, z.lat) < z.radiusM && agl <= z.maxAltM) return false;
  }
  if (wakeBoxes) {
    for (let i = 0; i < wakeBoxes.length; i++) {
      const wb = wakeBoxes[i];
      if (agl <= wb.maxAltM && haversineM(lon, lat, wb.lon, wb.lat) < wb.radiusM) return false;
    }
  }
  return true;
}

function smoothAndResamplePath(rawPts, origin, dest, wakeBoxes, helipadOn, eventNfzOn, riskWeight) {
  if (rawPts.length <= 2) return rawPts;
  const anchor = [rawPts[0]];
  let i = 0;
  while (i < rawPts.length - 1) {
    let bestJ = i + 1;
    const maxLookahead = riskWeight > 0.4 ? 10 : 28;
    for (let j = Math.min(rawPts.length - 1, i + maxLookahead); j > i + 1; j--) {
      const a = rawPts[i], b = rawPts[j];
      const segM = haversineM(a.lon, a.lat, b.lon, b.lat);
      const steps = Math.max(2, Math.ceil(segM / 25.0));
      let clear = true;
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        const slon = a.lon + (b.lon - a.lon) * t;
        const slat = a.lat + (b.lat - a.lat) * t;
        const sagl = a.agl + (b.agl - a.agl) * t;
        if (!isPointClear(slon, slat, sagl, origin, dest, wakeBoxes, helipadOn, eventNfzOn)) {
          clear = false;
          break;
        }
        if (riskWeight > 0.35) {
          const [rr, cc] = lonLatToCell(slon, slat);
          if (state.grid.risk[rr * state.grid.cols + cc] >= 6.0 && a.risk < 5.0 && b.risk < 5.0) {
            clear = false;
            break;
          }
        }
      }
      if (clear) { bestJ = j; break; }
    }
    anchor.push(rawPts[bestJ]);
    i = bestJ;
  }

  const resampled = [];
  for (let k = 0; k < anchor.length - 1; k++) {
    const a = anchor[k], b = anchor[k + 1];
    const segM = haversineM(a.lon, a.lat, b.lon, b.lat);
    const n = Math.max(1, Math.ceil(segM / 65.0));
    for (let s = 0; s < n; s++) {
      const t = s / n;
      const lon = a.lon + (b.lon - a.lon) * t;
      const lat = a.lat + (b.lat - a.lat) * t;
      const agl = a.agl + (b.agl - a.agl) * t;
      const groundM = sampleGroundNap(lon, lat);
      const obsM = sampleObstacleAgl(lon, lat);
      const [rr, cc] = lonLatToCell(lon, lat);
      resampled.push({
        lon, lat, agl, groundM, obsM,
        ellipAlt: groundM + GEOID_OFFSET_M + agl,
        mslAlt: groundM + agl,
        clearance: agl - obsM,
        risk: state.grid.risk[rr * state.grid.cols + cc],
      });
    }
  }
  resampled.push(anchor[anchor.length - 1]);
  return resampled;
}

function solve3DCorridor(wakeBoxes, riskWeightOverride = null, windOverride = null) {
  if (!state.grid) return null;
  const g = state.grid;
  const rows = g.rows, cols = g.cols, layers = ALT_LAYERS.length;

  const origin = state.origin;
  const dest = state.dest;

  const [sr, sc] = lonLatToCell(origin.lon, origin.lat);
  const [er, ec] = lonLatToCell(dest.lon, dest.lat);
  const sLayer = 1, eLayer = 1;

  const riskWeight = riskWeightOverride !== null
    ? riskWeightOverride
    : parseInt(document.getElementById("risk-weight").value, 10) / 100.0;
  const helipadOn = document.getElementById("toggle-helipad").checked;
  const eventNfzOn = document.getElementById("toggle-event-nfz").checked;
  const ehtwEl = document.getElementById("toggle-ehtw");
  const ehtwOn = ehtwEl ? ehtwEl.checked : false;
  const wind = windOverride || getActiveWind();

  const totalNodes = rows * cols * layers;
  const gScore = new Float32Array(totalNodes).fill(1e12);
  const parent = new Int32Array(totalNodes).fill(-1);
  const closed = new Uint8Array(totalNodes);

  const idxOf = (r, c, l) => (l * rows + r) * cols + c;
  const startIdx = idxOf(sr, sc, sLayer);
  const goalIdx = idxOf(er, ec, eLayer);

  const windFromRad = (wind.dir80 * Math.PI) / 180;
  const windDirVecX = -Math.sin(windFromRad);
  const windDirVecY = -Math.cos(windFromRad);

  function isBlocked(r, c, l) {
    const alt = ALT_LAYERS[l];
    const obsH = g.max_obs_m[r * cols + c];
    const isEndpoint = (Math.abs(r - sr) <= 2 && Math.abs(c - sc) <= 2) || (Math.abs(r - er) <= 2 && Math.abs(c - ec) <= 2);
    if (!isEndpoint && alt < obsH + 15.0) return true;

    const [lon, lat] = cellCenter(r, c);
    if (helipadOn && !isEndpoint) {
      if (haversineM(lon, lat, HELIPAD.lon, HELIPAD.lat) < HELIPAD.radiusM && alt <= HELIPAD.maxAltM) return true;
    }
    if (eventNfzOn && !isEndpoint) {
      if (haversineM(lon, lat, EVENT_NFZ.lon, EVENT_NFZ.lat) < EVENT_NFZ.radiusM && alt <= EVENT_NFZ.maxAltM) return true;
    }
    if (ehtwOn && !isEndpoint) {
      if (haversineM(lon, lat, EHTW_ATZ.lon, EHTW_ATZ.lat) < EHTW_ATZ.radiusM && alt <= EHTW_ATZ.maxAltM) return true;
    }
    for (let i = 0; i < state.customNfzs.length; i++) {
      const z = state.customNfzs[i];
      if (!isEndpoint && haversineM(lon, lat, z.lon, z.lat) < z.radiusM && alt <= z.maxAltM) return true;
    }
    return false;
  }

  function wakePenalty(r, c, l) {
    const alt = ALT_LAYERS[l];
    const [lon, lat] = cellCenter(r, c);
    for (let i = 0; i < wakeBoxes.length; i++) {
      const wb = wakeBoxes[i];
      if (alt <= wb.maxAltM && haversineM(lon, lat, wb.lon, wb.lat) < wb.radiusM) return 1;
    }
    return 0;
  }

  gScore[startIdx] = 0;
  const heap = new MinHeap();
  heap.push([0, startIdx]);

  const dirs = [
    [1, 0, 0, 50], [-1, 0, 0, 50], [0, 1, 0, 50], [0, -1, 0, 50],
    [1, 1, 0, 70.7], [1, -1, 0, 70.7], [-1, 1, 0, 70.7], [-1, -1, 0, 70.7],
    [0, 0, 1, 35], [0, 0, -1, 35],
  ];

  while (heap.size > 0) {
    const [, cur] = heap.pop();
    if (cur === goalIdx) break;
    if (closed[cur]) continue;
    closed[cur] = 1;
    const curG = gScore[cur];

    const l = Math.floor(cur / (rows * cols));
    const rem = cur % (rows * cols);
    const r = Math.floor(rem / cols);
    const c = rem % cols;

    for (let d = 0; d < dirs.length; d++) {
      const nr = r + dirs[d][0];
      const nc = c + dirs[d][1];
      const nl = l + dirs[d][2];
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols || nl < 0 || nl >= layers) continue;
      if (isBlocked(nr, nc, nl)) continue;

      const nIdx = idxOf(nr, nc, nl);
      if (closed[nIdx]) continue;

      const stepDist = dirs[d][3];
      const cellRisk = g.risk[nr * cols + nc];
      const wakePen = wakePenalty(nr, nc, nl);

      const layerWind = getWindAtAlt(ALT_LAYERS[nl], wind);
      const moveX = dirs[d][1];
      const moveY = -dirs[d][0];
      const norm = Math.hypot(moveX, moveY) || 1;
      const tailwind = (moveX / norm) * windDirVecX * layerWind + (moveY / norm) * windDirVecY * layerWind;
      const windCost = Math.max(0, -tailwind * 2.2);

      const distFactor = (1.15 - riskWeight * 0.7) * stepDist;
      const riskFactor = riskWeight * (cellRisk * 16.0);
      const stepCost = distFactor + riskFactor + wakePen * 180.0 + windCost;

      const cand = curG + stepCost;
      if (cand < gScore[nIdx]) {
        gScore[nIdx] = cand;
        parent[nIdx] = cur;
        const h = Math.hypot((er - nr) * 50, (ec - nc) * 50) * (1.15 - riskWeight * 0.7);
        heap.push([cand + h, nIdx]);
      }
    }
  }

  if (parent[goalIdx] === -1) return null;
  const rawPts = [];
  let cur = goalIdx;
  while (cur !== -1) {
    const l = Math.floor(cur / (rows * cols));
    const rem = cur % (rows * cols);
    const r = Math.floor(rem / cols);
    const c = rem % cols;
    const [lon, lat] = cellCenter(r, c);
    const ground = g.ground_m[r * cols + c];
    const obs = g.max_obs_m[r * cols + c];
    const agl = ALT_LAYERS[l];
    rawPts.push({
      lon, lat, agl,
      groundM: ground,
      obsM: obs,
      ellipAlt: ground + GEOID_OFFSET_M + agl,
      mslAlt: ground + agl,
      clearance: agl - obs,
      risk: g.risk[r * cols + c],
    });
    cur = parent[cur];
  }
  rawPts.reverse();

  const smoothedRaw = smoothAndResamplePath(rawPts, origin, dest, wakeBoxes, helipadOn, eventNfzOn, riskWeight);
  const gStart = sampleGroundNap(origin.lon, origin.lat);
  const gEnd = sampleGroundNap(dest.lon, dest.lat);
  const startAgl = Math.max(4.0, sampleObstacleAgl(origin.lon, origin.lat) * 0.6);
  const endAgl = Math.max(4.0, sampleObstacleAgl(dest.lon, dest.lat) * 0.6);

  const fullPts = [
    { lon: origin.lon, lat: origin.lat, agl: startAgl, groundM: gStart, obsM: startAgl, ellipAlt: gStart + GEOID_OFFSET_M + startAgl, mslAlt: gStart + startAgl, clearance: 15, risk: 2 },
    ...smoothedRaw,
    { lon: dest.lon, lat: dest.lat, agl: endAgl, groundM: gEnd, obsM: endAgl, ellipAlt: gEnd + GEOID_OFFSET_M + endAgl, mslAlt: gEnd + endAgl, clearance: 15, risk: 3 },
  ];

  let distM = 0;
  let minClear = 999;
  let highRiskCount = 0;
  let altSum = 0;
  for (let i = 1; i < fullPts.length; i++) {
    const a = fullPts[i - 1], b = fullPts[i];
    distM += Math.hypot(haversineM(a.lon, a.lat, b.lon, b.lat), b.mslAlt - a.mslAlt);
  }
  smoothedRaw.forEach((p) => {
    if (p.clearance < minClear) minClear = p.clearance;
    if (p.risk >= 6.0) highRiskCount += 1;
    altSum += p.agl;
  });

  return {
    points: fullPts,
    distKm: distM / 1000.0,
    avgAlt: altSum / Math.max(1, smoothedRaw.length),
    minClearance: Math.max(0, minClear),
    highRiskPct: (highRiskCount / Math.max(1, smoothedRaw.length)) * 100.0,
    wakesAvoided: wakeBoxes.length,
  };
}

function computeFlightPhysics(points, drone, wind) {
  const windToRad = ((wind.dir80 + 180) % 360) * (Math.PI / 180);
  const cumTimeSec = [0];
  const cumBatteryUsedWh = [0];
  const segSpeeds = [];

  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const horizM = haversineM(a.lon, a.lat, b.lon, b.lat);
    const dAlt = b.mslAlt - a.mslAlt;
    const hdgRad = (bearingDeg(a.lon, a.lat, b.lon, b.lat) * Math.PI) / 180;
    const midAgl = (a.agl + b.agl) * 0.5;
    const localWind = getWindAtAlt(midAgl, wind);
    const tailwind = localWind * Math.cos(windToRad - hdgRad);
    const groundSpeed = Math.max(7.0, drone.speed + tailwind * 0.7);
    segSpeeds.push(groundSpeed);

    const cruiseSec = horizM / groundSpeed;
    const vertSec = dAlt > 0 ? dAlt / 3.5 : Math.abs(dAlt) / 2.5;
    const dtSec = Math.max(0.5, cruiseSec + vertSec * 0.65);

    const windPenaltyRatio = Math.pow(drone.speed / groundSpeed, 1.3);
    const energyWh = (drone.cruiseWatts * windPenaltyRatio * (cruiseSec / 3600)) + (drone.hoverWatts * (vertSec / 3600));

    cumTimeSec.push(cumTimeSec[cumTimeSec.length - 1] + dtSec);
    cumBatteryUsedWh.push(cumBatteryUsedWh[cumBatteryUsedWh.length - 1] + energyWh);
  }

  const totalSec = Math.round(cumTimeSec[cumTimeSec.length - 1]);
  const totalWh = cumBatteryUsedWh[cumBatteryUsedWh.length - 1];
  const avgGroundSpeed = segSpeeds.length ? segSpeeds.reduce((s, v) => s + v, 0) / segSpeeds.length : drone.speed;
  const avgWindDelta = avgGroundSpeed - drone.speed;

  return { cumTimeSec, cumBatteryUsedWh, totalSec, totalWh, avgGroundSpeed, avgWindDelta };
}

function drawElevationProfile(points, progress = null) {
  const svg = document.getElementById("profile-chart");
  if (!svg || !points || points.length < 2) return;
  const W = 260, H = 88, padX = 6, padY = 8;
  const minG = Math.min(...points.map((p) => p.groundM)) - 2;
  const maxY = Math.max(135, ...points.map((p) => p.mslAlt - minG + 12));

  const toX = (i) => padX + (i / (points.length - 1)) * (W - 2 * padX);
  const toY = (v) => H - padY - (Math.max(0, Math.min(maxY, v)) / maxY) * (H - 2 * padY);

  let gndArea = `M ${toX(0)} ${H - padY}`;
  let obsPath = "";
  let fltPath = "";

  points.forEach((p, i) => {
    const x = toX(i).toFixed(1);
    const relG = p.groundM - minG;
    gndArea += ` L ${x} ${toY(relG).toFixed(1)}`;
    obsPath += (i === 0 ? "M" : "L") + ` ${x} ${toY(relG + p.obsM).toFixed(1)}`;
    fltPath += (i === 0 ? "M" : "L") + ` ${x} ${toY(relG + p.agl).toFixed(1)}`;
  });
  gndArea += ` L ${toX(points.length - 1)} ${H - padY} Z`;

  let markerHtml = "";
  if (progress !== null) {
    const idx = Math.min(points.length - 1, Math.round(progress * (points.length - 1)));
    const p = points[idx];
    const mx = toX(idx).toFixed(1);
    const my = toY(p.groundM - minG + p.agl).toFixed(1);
    markerHtml = `<line x1="${mx}" y1="${padY}" x2="${mx}" y2="${H - padY}" stroke="#94a3b8" stroke-dasharray="2,2" stroke-width="1"/>
                  <circle cx="${mx}" cy="${my}" r="3.5" fill="#38bdf8" stroke="#ffffff" stroke-width="1.2"/>`;
  }

  svg.innerHTML = `
    <path d="${gndArea}" fill="#475569" opacity="0.65"/>
    <path d="${obsPath}" fill="none" stroke="#fb923c" stroke-width="1.4"/>
    <path d="${fltPath}" fill="none" stroke="#38bdf8" stroke-width="2.2"/>
    ${markerHtml}
  `;
}

function updateUIAndRender() {
  const wind = getActiveWind();
  const wakeBoxes = computeWakeZones(wind);
  const drone = DRONES[document.getElementById("drone-select").value];
  const weatherHold = wind.gusts > drone.maxWind;

  const badge = document.getElementById("status-badge");
  const banner = document.getElementById("weather-banner");
  const modeTag = wind.override ? "SIMULATED" : `Open-Meteo (${state.weather.source})`;
  banner.textContent =
    `${modeTag}: 80m ${wind.w80.toFixed(1)} m/s (${wind.dir80} deg) | Gusts ${wind.gusts.toFixed(1)} m/s | Precip ${state.weather.precip} mm`;

  if (weatherHold) {
    badge.textContent = "WEATHER HOLD";
    badge.className = "badge hold";
  } else {
    badge.textContent = "FLIGHT CLEARED";
    badge.className = "badge cleared";
  }

  renderEndpointsAndHazards();

  const route = solve3DCorridor(wakeBoxes, null, wind);
  const naiveRoute = solve3DCorridor([], 0.0, wind);
  const roadRoute = computeRoadRoute(state.origin, state.dest);
  state.currentRoute = route;
  state.currentRoadRoute = roadRoute;

  ["routeEntity", "wallEntity", "compareEntity", "roadEntity", "droneEntity", "droneShadowEntity", "tetherEntity", "ambulanceEntity"].forEach((k) => {
    if (layerGroups[k]) {
      viewer.entities.remove(layerGroups[k]);
      layerGroups[k] = null;
    }
  });
  stopFlightAnimation();

  if (roadRoute && roadRoute.coordinates.length >= 2) {
    const roadFlat = roadRoute.coordinates.flatMap(([lon, lat]) => [
      lon, lat, sampleGroundNap(lon, lat) + GEOID_OFFSET_M + 1.8,
    ]);
    layerGroups.roadEntity = viewer.entities.add({
      name: `Ground Ambulance Route (${roadRoute.distance_km} km)`,
      show: document.getElementById("toggle-road").checked,
      polyline: {
        positions: Cesium.Cartesian3.fromDegreesArrayHeights(roadFlat),
        width: 4,
        material: new Cesium.PolylineDashMaterialProperty({
          color: Cesium.Color.GOLD.withAlpha(0.9),
          dashLength: 14,
        }),
      },
    });
  }

  const roadEtaSec = roadRoute ? roadRoute.eta_seconds : 650;
  document.getElementById("metric-road-time").textContent =
    `Ambulance ETA (${roadRoute ? roadRoute.distance_km : "--"} km): ${Math.floor(roadEtaSec / 60)}m ${roadEtaSec % 60}s`;

  const bigMetric = document.getElementById("metric-flight-time");
  const savedMetric = document.getElementById("metric-time-saved");
  const explainEl = document.getElementById("route-explanation");

  if (!route) {
    bigMetric.textContent = "NO PATH";
    bigMetric.className = "big-metric hold";
    savedMetric.textContent = "Blocked by active exclusion zones";
    explainEl.textContent = "No obstacle-free corridor exists between these locations under current restrictions.";
    return;
  }

  if (naiveRoute) {
    const naivePos = naiveRoute.points.flatMap((p) => [p.lon, p.lat, p.ellipAlt]);
    layerGroups.compareEntity = viewer.entities.add({
      name: "Unoptimized Shortest Baseline",
      show: document.getElementById("toggle-compare").checked,
      polyline: {
        positions: Cesium.Cartesian3.fromDegreesArrayHeights(naivePos),
        width: 2.5,
        material: new Cesium.PolylineDashMaterialProperty({
          color: Cesium.Color.fromCssColorString("#cbd5e1").withAlpha(0.75),
          dashLength: 10,
        }),
      },
    });
  }

  const physics = computeFlightPhysics(route.points, drone, wind);
  route.physics = physics;
  const flightSec = physics.totalSec;

  const posFlat = route.points.flatMap((p) => [p.lon, p.lat, p.ellipAlt]);
  const positions = Cesium.Cartesian3.fromDegreesArrayHeights(posFlat);

  layerGroups.routeEntity = viewer.entities.add({
    name: "Optimized 3D Medical Drone Corridor",
    polyline: {
      positions,
      width: 6,
      material: weatherHold
        ? new Cesium.PolylineDashMaterialProperty({ color: Cesium.Color.RED, dashLength: 12 })
        : new Cesium.PolylineGlowMaterialProperty({ glowPower: 0.28, color: Cesium.Color.DEEPSKYBLUE }),
    },
  });

  layerGroups.wallEntity = viewer.entities.add({
    name: "Corridor Ground Projection Curtain",
    wall: {
      positions,
      maximumHeights: route.points.map((p) => p.ellipAlt),
      minimumHeights: route.points.map((p) => p.groundM + GEOID_OFFSET_M + 0.5),
      material: (weatherHold ? Cesium.Color.RED : Cesium.Color.DEEPSKYBLUE).withAlpha(0.15),
    },
  });

  state.lastRouteGeoJSON = {
    type: "FeatureCollection",
    features: [{
      type: "Feature",
      properties: {
        origin: state.origin.name,
        destination: state.dest.name,
        aircraft: drone.name,
        status: weatherHold ? "WEATHER_HOLD" : "FLIGHT_CLEARED",
        distance_km: Number(route.distKm.toFixed(2)),
        flight_seconds: flightSec,
        energy_wh: Number(physics.totalWh.toFixed(1)),
        avg_altitude_agl_m: Number(route.avgAlt.toFixed(1)),
        min_clearance_m: Number(route.minClearance.toFixed(1)),
        high_risk_overflight_pct: Number(route.highRiskPct.toFixed(1)),
      },
      geometry: {
        type: "LineString",
        coordinates: route.points.map((p) => [p.lon, p.lat, Number(p.mslAlt.toFixed(1))]),
      },
    }],
  };

  const dropRisk = naiveRoute ? Math.max(0, naiveRoute.highRiskPct - route.highRiskPct) : 0;
  if (weatherHold) {
    bigMetric.textContent = "WEATHER HOLD";
    bigMetric.className = "big-metric hold";
    savedMetric.textContent = `Gusts exceed ${drone.maxWind} m/s; dispatch ambulance`;
    explainEl.textContent = `Flight grounded: gusts (${wind.gusts.toFixed(1)} m/s) exceed ${drone.name}'s ${drone.maxWind} m/s threshold. Ground ambulance remains fastest safe option.`;
  } else {
    const savedSec = roadEtaSec - flightSec;
    bigMetric.textContent = `${Math.floor(flightSec / 60)}m ${flightSec % 60}s`;
    bigMetric.className = "big-metric";
    savedMetric.textContent = savedSec > 0
      ? `${Math.floor(savedSec / 60)}m ${savedSec % 60}s faster (${Math.round((savedSec / roadEtaSec) * 100)}% time saved)`
      : "Road transport competitive";

    const helipadNote = document.getElementById("toggle-helipad").checked ? "skirts active MST helipad, " : "";
    const eventNote = document.getElementById("toggle-event-nfz").checked ? "avoids Stationsplein event NFZ, " : "";
    explainEl.textContent =
      `${state.origin.name} to ${state.dest.name} at ${route.avgAlt.toFixed(0)} m AGL (${route.minClearance.toFixed(1)} m clearance), ${helipadNote}${eventNote}cutting high-risk overflight by ${dropRisk.toFixed(1)}% vs. the naive path.`;
  }

  document.getElementById("m-dist").textContent = `${route.distKm.toFixed(2)} km`;
  document.getElementById("m-alt").textContent = `${route.avgAlt.toFixed(0)} m AGL`;
  document.getElementById("m-clear").textContent = `${route.minClearance.toFixed(1)} m`;
  document.getElementById("m-highrisk").textContent = `${route.highRiskPct.toFixed(1)}%`;
  document.getElementById("m-risk-gain").textContent = dropRisk > 0 ? `-${dropRisk.toFixed(1)}%` : "Optimal";
  document.getElementById("m-wakes").textContent = wakeBoxes.length === 0 ? "0 (calm)" : `${wakeBoxes.length} active`;
  const windSign = physics.avgWindDelta >= 0 ? "+" : "";
  document.getElementById("m-wind-eff").textContent = `${windSign}${physics.avgWindDelta.toFixed(1)} m/s`;
  document.getElementById("m-sora").textContent =
    route.highRiskPct < 8 ? "LOW" : route.highRiskPct < 20 ? "MEDIUM" : "ELEVATED";

  drawElevationProfile(route.points, null);

  const previewIdx = Math.min(route.points.length - 1, Math.max(1, Math.floor(route.points.length * 0.28)));
  const startDronePt = route.points[previewIdx];
  const nextDronePt = route.points[Math.min(route.points.length - 1, previewIdx + 1)];
  const initHdg = bearingDeg(startDronePt.lon, startDronePt.lat, nextDronePt.lon, nextDronePt.lat);
  const g0 = startDronePt.groundM + GEOID_OFFSET_M;

  layerGroups.droneEntity = viewer.entities.add({
    name: `${drone.name} (Medical VTOL)`,
    position: Cesium.Cartesian3.fromDegrees(startDronePt.lon, startDronePt.lat, startDronePt.ellipAlt),
    billboard: {
      image: "assets/drone.svg",
      width: 52,
      height: 52,
      rotation: -Cesium.Math.toRadians(initHdg),
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    },
    label: {
      text: `${Math.round(startDronePt.agl)} m AGL`,
      font: "600 11px sans-serif",
      pixelOffset: new Cesium.Cartesian2(0, -34),
      fillColor: Cesium.Color.WHITE,
      showBackground: true,
      backgroundColor: Cesium.Color.fromCssColorString("#0284c7"),
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    },
  });

  layerGroups.droneShadowEntity = viewer.entities.add({
    position: Cesium.Cartesian3.fromDegrees(startDronePt.lon, startDronePt.lat, g0 + 0.6),
    ellipse: {
      semiMajorAxis: 18,
      semiMinorAxis: 18,
      height: g0 + 0.6,
      material: Cesium.Color.DEEPSKYBLUE.withAlpha(0.28),
      outline: true,
      outlineColor: Cesium.Color.CYAN,
    },
  });

  layerGroups.tetherEntity = viewer.entities.add({
    polyline: {
      positions: Cesium.Cartesian3.fromDegreesArrayHeights([startDronePt.lon, startDronePt.lat, g0 + 0.6, startDronePt.lon, startDronePt.lat, startDronePt.ellipAlt]),
      width: 2,
      material: new Cesium.PolylineDashMaterialProperty({ color: Cesium.Color.CYAN, dashLength: 8 }),
    },
  });

  if (roadRoute && roadRoute.coordinates.length >= 2) {
    const [alon, alat] = samplePolylineProgress(roadRoute.coordinates, 0.12);
    const ag = sampleGroundNap(alon, alat) + GEOID_OFFSET_M;
    layerGroups.ambulanceEntity = viewer.entities.add({
      name: "Ground Ambulance",
      position: Cesium.Cartesian3.fromDegrees(alon, alat, ag + 12),
      billboard: {
        image: "assets/ambulance.svg",
        width: 32,
        height: 32,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
      label: {
        text: "Ambulance",
        font: "600 10px sans-serif",
        pixelOffset: new Cesium.Cartesian2(0, 24),
        fillColor: Cesium.Color.BLACK,
        showBackground: true,
        backgroundColor: Cesium.Color.GOLD.withAlpha(0.92),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
  }
}

function samplePolylineProgress(coords, progress) {
  if (!coords || coords.length < 2) return coords[0] || [6.852, 52.239];
  const exact = Math.max(0, Math.min(1, progress)) * (coords.length - 1);
  const idx = Math.floor(exact);
  const t = exact - idx;
  const a = coords[idx], b = coords[Math.min(idx + 1, coords.length - 1)];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function stopFlightAnimation() {
  state.isPlaying = false;
  if (state.animHandle) cancelAnimationFrame(state.animHandle);
  state.animHandle = null;
  document.getElementById("btn-play").textContent = "Launch Simulation";
  document.getElementById("flight-hud").classList.add("hidden");
  viewer.trackedEntity = undefined;
}

function toggleFlightAnimation() {
  if (!state.currentRoute || state.currentRoute.points.length < 2) return;
  if (state.isPlaying) {
    stopFlightAnimation();
    return;
  }

  state.isPlaying = true;
  state.animProgress = 0;
  state.animLastTs = performance.now();
  document.getElementById("btn-play").textContent = "Stop Simulation";
  document.getElementById("flight-hud").classList.remove("hidden");

  if (state.cameraMode === "chase" && layerGroups.droneEntity) {
    viewer.trackedEntity = layerGroups.droneEntity;
  }

  const pts = state.currentRoute.points;
  const physics = state.currentRoute.physics;
  const drone = DRONES[document.getElementById("drone-select").value];
  const wind = getActiveWind();
  const windToRad = ((wind.dir80 + 180) % 360) * (Math.PI / 180);
  const roadPts = state.currentRoadRoute ? state.currentRoadRoute.coordinates : [];
  const roadEtaSec = state.currentRoadRoute ? state.currentRoadRoute.eta_seconds : 650;
  const speedRatio = physics.totalSec / Math.max(1, roadEtaSec);
  const simDurationMs = 16000;

  function step(now) {
    if (!state.isPlaying) return;
    const dt = Math.min(100, now - state.animLastTs);
    state.animLastTs = now;
    state.animProgress += dt / simDurationMs;

    const ambProgress = Math.min(1.0, state.animProgress * speedRatio);
    if (state.animProgress >= 1.0) {
      state.animProgress = 1.0;
      const ambPct = Math.round(ambProgress * 100);
      document.getElementById("flight-progress-text").textContent = `Drone 100% | Ambulance ${ambPct}%`;
      drawElevationProfile(pts, 1.0);
      stopFlightAnimation();
      return;
    }

    const exact = state.animProgress * (pts.length - 1);
    const i = Math.floor(exact);
    const t = exact - i;
    const a = pts[i], b = pts[Math.min(i + 1, pts.length - 1)];
    const lon = a.lon + (b.lon - a.lon) * t;
    const lat = a.lat + (b.lat - a.lat) * t;
    const agl = a.agl + (b.agl - a.agl) * t;
    const ellipAlt = a.ellipAlt + (b.ellipAlt - a.ellipAlt) * t;
    const gEllip = (a.groundM + (b.groundM - a.groundM) * t) + GEOID_OFFSET_M;
    const hdg = bearingDeg(a.lon, a.lat, b.lon, b.lat);

    const localWind = getWindAtAlt(agl, wind);
    const segSpeed = Math.max(7.0, drone.speed + localWind * Math.cos(windToRad - (hdg * Math.PI) / 180) * 0.7);
    const whUsed = physics.cumBatteryUsedWh[i] + (physics.cumBatteryUsedWh[Math.min(i + 1, pts.length - 1)] - physics.cumBatteryUsedWh[i]) * t;
    const batPct = Math.max(10, Math.round((1.0 - whUsed / drone.batteryWh) * 100));

    layerGroups.droneEntity.position = Cesium.Cartesian3.fromDegrees(lon, lat, ellipAlt);
    layerGroups.droneEntity.billboard.rotation = -Cesium.Math.toRadians(hdg);
    layerGroups.droneEntity.label.text = `${Math.round(agl)} m AGL`;
    layerGroups.droneShadowEntity.position = Cesium.Cartesian3.fromDegrees(lon, lat, gEllip + 0.6);
    layerGroups.tetherEntity.polyline.positions = Cesium.Cartesian3.fromDegreesArrayHeights([
      lon, lat, gEllip + 0.6, lon, lat, ellipAlt,
    ]);

    if (layerGroups.ambulanceEntity && roadPts.length >= 2) {
      const [alon, alat] = samplePolylineProgress(roadPts, ambProgress);
      const ag = sampleGroundNap(alon, alat) + GEOID_OFFSET_M;
      layerGroups.ambulanceEntity.position = Cesium.Cartesian3.fromDegrees(alon, alat, ag + 12);
    }

    const ambPct = Math.round(ambProgress * 100);
    document.getElementById("hud-alt").textContent = `${Math.round(agl)} m`;
    document.getElementById("hud-spd").textContent = `${segSpeed.toFixed(1)} m/s`;
    document.getElementById("hud-hdg").textContent = `${Math.round(hdg)} deg`;
    document.getElementById("hud-bat").textContent = `${batPct}%`;
    document.getElementById("hud-amb").textContent = `${ambPct}%`;
    document.getElementById("flight-progress-text").textContent = `Drone ${Math.round(state.animProgress * 100)}% | Ambulance ${ambPct}%`;
    drawElevationProfile(pts, state.animProgress);

    state.animHandle = requestAnimationFrame(step);
  }
  state.animHandle = requestAnimationFrame(step);
}

// Unified map click handler: handles Pick Origin, Pick Dest, Drop NFZ, or Inspect 3DBAG Building!
const mapClickHandler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
mapClickHandler.setInputAction((movement) => {
  if (state.pickMode) {
    const ray = viewer.camera.getPickRay(movement.position);
    const cartesian = ray ? viewer.scene.globe.pick(ray, viewer.scene) : null;
    if (!cartesian) return;
    const carto = Cesium.Cartographic.fromCartesian(cartesian);
    const lon = Cesium.Math.toDegrees(carto.longitude);
    const lat = Cesium.Math.toDegrees(carto.latitude);

    if (state.pickMode === "origin") {
      state.origin = { name: `Custom (${lat.toFixed(4)}, ${lon.toFixed(4)})`, lon, lat };
      document.getElementById("origin-select").value = "custom";
    } else if (state.pickMode === "dest") {
      state.dest = { name: `Custom (${lat.toFixed(4)}, ${lon.toFixed(4)})`, lon, lat };
      document.getElementById("dest-select").value = "custom";
    } else if (state.pickMode === "nfz") {
      const gEllip = sampleGroundNap(lon, lat) + GEOID_OFFSET_M;
      state.customNfzs.push({ lon, lat, radiusM: 180, maxAltM: 140 });
      const ent = viewer.entities.add({
        name: `Custom No-Fly Zone #${state.customNfzs.length}`,
        position: Cesium.Cartesian3.fromDegrees(lon, lat, gEllip + 70),
        cylinder: {
          length: 140,
          topRadius: 180,
          bottomRadius: 180,
          material: Cesium.Color.CRIMSON.withAlpha(0.24),
          outline: true,
          outlineColor: Cesium.Color.CRIMSON,
        },
      });
      layerGroups.customNfzEntities.push(ent);
      document.getElementById("custom-nfz-count").textContent = String(state.customNfzs.length);
    }

    setPickMode(null);
    updateUIAndRender();
    return;
  }

  // Otherwise inspect clicked 3DBAG 3D building feature
  const picked = viewer.scene.pick(movement.position);
  if (picked && typeof picked.getProperty === "function") {
    const hNok = picked.getProperty("b3_h_nok");
    const hGnd = picked.getProperty("b3_h_maaiveld");
    const floors = picked.getProperty("b3_bouwlagen");
    const roof = picked.getProperty("b3_dak_type");
    const year = picked.getProperty("oorspronkelijkbouwjaar");
    const box = document.getElementById("building-inspector");
    const txt = document.getElementById("building-info-text");
    if (hNok !== undefined && hGnd !== undefined) {
      box.classList.remove("hidden");
      const hAgl = (hNok - hGnd).toFixed(1);
      txt.textContent = `Height: ${hAgl} m | Floors: ${floors ?? "?"} | Roof: ${roof ?? "?"} | Built: ${year ?? "?"}`;
    }
  }
}, Cesium.ScreenSpaceEventType.LEFT_CLICK);

function setPickMode(mode) {
  state.pickMode = mode;
  document.getElementById("btn-pick-origin").classList.toggle("active", mode === "origin");
  document.getElementById("btn-pick-dest").classList.toggle("active", mode === "dest");
  document.getElementById("btn-place-nfz").classList.toggle("active", mode === "nfz");
  document.getElementById("btn-place-nfz").textContent = mode === "nfz" ? "Click Map to Drop..." : "Drop Custom No-Fly Zone";
  document.getElementById("cesiumContainer").classList.toggle("placing-cursor", Boolean(mode));
}

function populatePlaceDropdowns() {
  const oSel = document.getElementById("origin-select");
  const dSel = document.getElementById("dest-select");
  [oSel, dSel].forEach((sel) => {
    sel.innerHTML = "";
    Object.entries(PLACES).forEach(([k, v]) => {
      const opt = document.createElement("option");
      opt.value = k;
      opt.textContent = v.name;
      sel.appendChild(opt);
    });
    const customOpt = document.createElement("option");
    customOpt.value = "custom";
    customOpt.textContent = "Custom / Map Pin";
    sel.appendChild(customOpt);
  });
  oSel.value = "ut_campus";
  dSel.value = "mst_hospital";
}

function applyPreset(name) {
  document.querySelectorAll(".preset-btn").forEach((b) => b.classList.remove("active"));
  if (name === "clear") {
    document.getElementById("preset-clear").classList.add("active");
    document.getElementById("toggle-helipad").checked = true;
    document.getElementById("toggle-event-nfz").checked = false;
    document.getElementById("toggle-gust-sim").checked = false;
    document.getElementById("gust-slider-wrap").classList.add("hidden");
  } else if (name === "storm") {
    document.getElementById("preset-storm").classList.add("active");
    document.getElementById("toggle-gust-sim").checked = true;
    document.getElementById("gust-slider").value = "14.0";
    document.getElementById("gust-slider-val").textContent = "14.0 m/s";
    document.getElementById("gust-slider-wrap").classList.remove("hidden");
  } else if (name === "detour") {
    document.getElementById("preset-detour").classList.add("active");
    document.getElementById("toggle-helipad").checked = true;
    document.getElementById("toggle-event-nfz").checked = true;
    document.getElementById("toggle-gust-sim").checked = false;
    document.getElementById("gust-slider-wrap").classList.add("hidden");
  }
  if (layerGroups.helipadEntity) layerGroups.helipadEntity.show = document.getElementById("toggle-helipad").checked;
  if (layerGroups.heliEntity) layerGroups.heliEntity.show = document.getElementById("toggle-helipad").checked;
  if (layerGroups.eventNfzEntity) layerGroups.eventNfzEntity.show = document.getElementById("toggle-event-nfz").checked;
  updateUIAndRender();
}

function applyForecastHour(idx, rerender = true) {
  if (!state.hourlyWeather) return;
  const h = state.hourlyWeather;
  const safeIdx = Math.max(0, Math.min(h.time.length - 1, idx));
  state.forecastHourIdx = safeIdx;
  state.weather = {
    w10: h.wind_speed_10m[safeIdx],
    w80: h.wind_speed_80m[safeIdx],
    w120: h.wind_speed_120m[safeIdx],
    dir80: h.wind_direction_80m[safeIdx],
    gusts: h.wind_gusts_10m[safeIdx],
    precip: h.precipitation[safeIdx],
    source: state.weather.source === "live" ? "live" : "cached",
    timeStr: h.time[safeIdx] ? h.time[safeIdx].slice(11, 16) + " UTC" : "",
  };
  document.getElementById("forecast-hour").value = String(safeIdx);
  document.getElementById("forecast-time-label").textContent = state.weather.timeStr || `+${safeIdx}h`;
  if (rerender) updateUIAndRender();
}

function initWindParticles() {
  if (!state.grid) return;
  layerGroups.windCollection = viewer.scene.primitives.add(new Cesium.PolylineCollection());
  const b = state.grid.wgs84_bounds;
  for (let i = 0; i < 32; i++) {
    const lon = b.min_lon + Math.random() * (b.max_lon - b.min_lon);
    const lat = b.min_lat + Math.random() * (b.max_lat - b.min_lat);
    const alt = 118 + Math.random() * 35;
    const pl = layerGroups.windCollection.add({
      positions: Cesium.Cartesian3.fromDegreesArrayHeights([lon, lat, alt, lon + 0.001, lat, alt]),
      width: 2.0,
      material: Cesium.Material.fromType("Color", {
        color: Cesium.Color.fromCssColorString("#38bdf8").withAlpha(0.55),
      }),
    });
    windParticles.push({ lon, lat, alt, pl });
  }
}

function startAmbientLoop() {
  let prev = performance.now();
  function tick(now) {
    const dt = Math.min(0.1, (now - prev) / 1000.0);
    prev = now;

    if (layerGroups.heliEntity && document.getElementById("toggle-helipad").checked) {
      const angle = (now / 4500.0) % (Math.PI * 2);
      const rDegLat = 145 / 110540;
      const rDegLon = 145 / (111320 * Math.cos((HELIPAD.lat * Math.PI) / 180));
      const hlon = HELIPAD.lon + Math.cos(angle) * rDegLon;
      const hlat = HELIPAD.lat + Math.sin(angle) * rDegLat;
      const hg = sampleGroundNap(hlon, hlat) + GEOID_OFFSET_M;
      layerGroups.heliEntity.position = Cesium.Cartesian3.fromDegrees(hlon, hlat, hg + 95);
      layerGroups.heliEntity.billboard.rotation = -angle;
    }

    if (layerGroups.windCollection && state.grid) {
      const showParticles = document.getElementById("toggle-wind-particles").checked;
      layerGroups.windCollection.show = showParticles;
      if (showParticles) {
        const wind = getActiveWind();
        const downwindRad = ((wind.dir80 + 180) % 360) * (Math.PI / 180);
        const speedVis = Math.max(25.0, wind.w80 * 28.0);
        const streakLen = Math.max(90.0, Math.min(340.0, wind.w80 * 32.0));
        const b = state.grid.wgs84_bounds;

        const vx = Math.sin(downwindRad) * speedVis;
        const vy = Math.cos(downwindRad) * speedVis;
        const lx = Math.sin(downwindRad) * streakLen;
        const ly = Math.cos(downwindRad) * streakLen;

        for (let i = 0; i < windParticles.length; i++) {
          const p = windParticles[i];
          const cosLat = Math.cos((p.lat * Math.PI) / 180);
          p.lon += (vx * dt) / (111320 * cosLat);
          p.lat += (vy * dt) / 110540;
          if (p.lon < b.min_lon) p.lon = b.max_lon;
          if (p.lon > b.max_lon) p.lon = b.min_lon;
          if (p.lat < b.min_lat) p.lat = b.max_lat;
          if (p.lat > b.max_lat) p.lat = b.min_lat;

          const lon2 = p.lon + lx / (111320 * cosLat);
          const lat2 = p.lat + ly / 110540;
          p.pl.positions = Cesium.Cartesian3.fromDegreesArrayHeights([p.lon, p.lat, p.alt, lon2, lat2, p.alt]);
        }
      }
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

async function fetchWithTimeout(url, timeoutMs = 3500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function loadCachedWeather() {
  try {
    const fb = await fetch("data/sample_weather.json").then((r) => r.json());
    state.hourlyWeather = fb.hourly;
    state.weather.source = "cached";
    applyForecastHour(new Date().getUTCHours(), false);
  } catch (_) {}
}

async function loadLiveWeather() {
  try {
    const res = await fetchWithTimeout(OPEN_METEO_URL, 3500);
    if (!res.ok) return;
    const data = await res.json();
    state.hourlyWeather = data.hourly;
    state.weather.source = "live";
    const clk = document.getElementById("live-clock");
    if (clk) clk.textContent = `LIVE ${new Date().toTimeString().slice(0, 5)}`;
    applyForecastHour(state.forecastHourIdx, true);
  } catch (err) {
    console.warn("Live Open-Meteo fetch timed out or failed; keeping cached weather.", err);
  }
}

async function loadStyled3DBAG() {
  try {
    const tileset = await Cesium.Cesium3DTileset.fromUrl(THREE_DBAG_TILESET);
    tileset.colorBlendMode = Cesium.ColorBlendMode.MIX;
    tileset.colorBlendAmount = 0.78;
    viewer.scene.primitives.add(tileset);
    layerGroups.tileset = tileset;
    applyTilesetStyle(state.activeBasemap);
    tileset.show = document.getElementById("toggle-3dbag").checked;
  } catch (err) {
    console.warn("3DBAG 3D Tiles unavailable:", err);
  }
}

async function init() {
  try {
    populatePlaceDropdowns();
    const [grid, tall, sens, graph, trees] = await Promise.all([
      fetch("data/corridor_grid.json").then((r) => r.json()),
      fetch("data/tall_buildings.json").then((r) => r.json()),
      fetch("data/sensitive_zones.json").then((r) => r.json()),
      fetch("data/road_graph.json").then((r) => r.json()),
      fetch("data/tree_canopy.json").then((r) => r.json()).catch(() => []),
    ]);
    state.grid = grid;
    state.tallBuildings = tall;
    state.sensitiveZones = sens;
    state.roadGraph = graph;
    state.treeCanopies = trees;

    // Build adjacency list from compact road_graph.json
    const adj = Array.from({ length: graph.nodes.length }, () => []);
    for (let i = 0; i < graph.edges.length; i++) {
      const [u, v, d] = graph.edges[i];
      adj[u].push([v, d]);
      adj[v].push([u, d]);
    }
    state.roadAdj = adj;

    viewer.terrainProvider = createAHNTerrainProvider();

    await loadCachedWeather();
    buildSensitiveMarkers();
    buildTreeCanopyLayer();
    buildSmoothRiskHeatmap();
    initWindParticles();
    updateUIAndRender();
    startAmbientLoop();

    setTimeout(loadLiveWeather, 50);
    setInterval(loadLiveWeather, 60000);
    loadStyled3DBAG();
  } catch (err) {
    console.error("Twin initialization failed:", err);
    document.getElementById("status-badge").textContent = "INIT ERROR";
    document.getElementById("status-badge").className = "badge hold";
    document.getElementById("weather-banner").textContent = `Initialization error: ${err.message || err}`;
  }
}

// UI Bindings
document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById("tab-route").classList.toggle("hidden", btn.dataset.tab !== "route");
    document.getElementById("tab-hazards").classList.toggle("hidden", btn.dataset.tab !== "hazards");
    document.getElementById("tab-ai").classList.toggle("hidden", btn.dataset.tab !== "ai");
  });
});

document.getElementById("btn-collapse-left").addEventListener("click", () => {
  const b = document.getElementById("left-body");
  b.classList.toggle("collapsed");
  document.getElementById("btn-collapse-left").textContent = b.classList.contains("collapsed") ? "+" : "-";
});
document.getElementById("btn-collapse-right").addEventListener("click", () => {
  const b = document.getElementById("right-body");
  b.classList.toggle("collapsed");
  document.getElementById("btn-collapse-right").textContent = b.classList.contains("collapsed") ? "+" : "-";
});

document.getElementById("origin-select").addEventListener("change", (e) => {
  if (PLACES[e.target.value]) {
    state.origin = { ...PLACES[e.target.value] };
    updateUIAndRender();
  }
});
document.getElementById("dest-select").addEventListener("change", (e) => {
  if (PLACES[e.target.value]) {
    state.dest = { ...PLACES[e.target.value] };
    updateUIAndRender();
  }
});

document.getElementById("btn-pick-origin").addEventListener("click", () => {
  setPickMode(state.pickMode === "origin" ? null : "origin");
});
document.getElementById("btn-pick-dest").addEventListener("click", () => {
  setPickMode(state.pickMode === "dest" ? null : "dest");
});
document.getElementById("btn-place-nfz").addEventListener("click", () => {
  setPickMode(state.pickMode === "nfz" ? null : "nfz");
});

document.getElementById("btn-gps-origin").addEventListener("click", () => {
  if (!navigator.geolocation) {
    document.getElementById("weather-banner").textContent = "Browser geolocation unavailable; use Pick on Map.";
    return;
  }
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const lon = pos.coords.longitude;
      const lat = pos.coords.latitude;
      const b = state.grid.wgs84_bounds;
      if (lon >= b.min_lon && lon <= b.max_lon && lat >= b.min_lat && lat <= b.max_lat) {
        state.origin = { name: "My Current GPS", lon, lat };
        document.getElementById("origin-select").value = "custom";
        updateUIAndRender();
      } else {
        document.getElementById("weather-banner").textContent =
          `Your GPS (${lat.toFixed(3)}, ${lon.toFixed(3)}) is outside the Enschede corridor; use Pick on Map.`;
      }
    },
    () => {
      document.getElementById("weather-banner").textContent = "Location permission denied; click Pick on Map to choose any spot.";
    },
    { timeout: 4000 }
  );
});

document.getElementById("btn-clear-nfz").addEventListener("click", () => {
  layerGroups.customNfzEntities.forEach((e) => viewer.entities.remove(e));
  layerGroups.customNfzEntities = [];
  state.customNfzs = [];
  document.getElementById("custom-nfz-count").textContent = "0";
  updateUIAndRender();
});

document.getElementById("preset-clear").addEventListener("click", () => applyPreset("clear"));
document.getElementById("preset-storm").addEventListener("click", () => applyPreset("storm"));
document.getElementById("preset-detour").addEventListener("click", () => applyPreset("detour"));

document.getElementById("btn-layers-toggle").addEventListener("click", () => {
  document.getElementById("layers-drawer").classList.toggle("hidden");
});
document.querySelectorAll(".basemap-btn").forEach((btn) => {
  btn.addEventListener("click", () => switchBasemap(btn.dataset.map));
});

document.getElementById("risk-weight").addEventListener("input", (e) => {
  document.getElementById("risk-weight-label").textContent = `${e.target.value}% Safety`;
});
document.getElementById("risk-weight").addEventListener("change", updateUIAndRender);
document.getElementById("drone-select").addEventListener("change", updateUIAndRender);

document.getElementById("toggle-helipad").addEventListener("change", (e) => {
  if (layerGroups.helipadEntity) layerGroups.helipadEntity.show = e.target.checked;
  if (layerGroups.heliEntity) layerGroups.heliEntity.show = e.target.checked;
  updateUIAndRender();
});
document.getElementById("toggle-event-nfz").addEventListener("change", (e) => {
  if (layerGroups.eventNfzEntity) layerGroups.eventNfzEntity.show = e.target.checked;
  updateUIAndRender();
});

document.getElementById("toggle-gust-sim").addEventListener("change", (e) => {
  document.getElementById("gust-slider-wrap").classList.toggle("hidden", !e.target.checked);
  updateUIAndRender();
});
document.getElementById("gust-slider").addEventListener("input", (e) => {
  document.getElementById("gust-slider-val").textContent = `${parseFloat(e.target.value).toFixed(1)} m/s`;
});
document.getElementById("gust-slider").addEventListener("change", updateUIAndRender);
document.getElementById("dir-slider").addEventListener("input", (e) => {
  document.getElementById("dir-slider-val").textContent = `${e.target.value} deg`;
});
document.getElementById("dir-slider").addEventListener("change", updateUIAndRender);

document.getElementById("toggle-3dbag").addEventListener("change", (e) => {
  if (layerGroups.tileset) layerGroups.tileset.show = e.target.checked;
});
document.getElementById("toggle-trees").addEventListener("change", (e) => {
  layerGroups.treeEntities.forEach((ent) => { ent.show = e.target.checked; });
});
document.getElementById("toggle-shadows").addEventListener("change", (e) => {
  viewer.shadows = e.target.checked;
  viewer.scene.globe.enableLighting = e.target.checked;
});
document.getElementById("toggle-risk-grid").addEventListener("change", (e) => {
  if (layerGroups.riskImageryLayer) layerGroups.riskImageryLayer.show = e.target.checked;
});
document.getElementById("toggle-wakes").addEventListener("change", (e) => {
  layerGroups.wakeEntities.forEach((ent) => { ent.show = e.target.checked; });
});
document.getElementById("toggle-ehtw").addEventListener("change", (e) => {
  if (layerGroups.ehtwEntity) layerGroups.ehtwEntity.show = e.target.checked;
  updateUIAndRender();
});
document.getElementById("toggle-compare").addEventListener("change", (e) => {
  if (layerGroups.compareEntity) layerGroups.compareEntity.show = e.target.checked;
});
document.getElementById("toggle-schools").addEventListener("change", (e) => {
  layerGroups.schoolEntities.forEach((ent) => { ent.show = e.target.checked; });
});
document.getElementById("toggle-road").addEventListener("change", (e) => {
  if (layerGroups.roadEntity) layerGroups.roadEntity.show = e.target.checked;
});

document.getElementById("forecast-hour").addEventListener("input", (e) => {
  applyForecastHour(parseInt(e.target.value, 10), true);
});
document.getElementById("btn-forecast-play").addEventListener("click", () => {
  const btn = document.getElementById("btn-forecast-play");
  if (state.forecastPlaying) {
    state.forecastPlaying = false;
    clearInterval(state.forecastTimer);
    btn.textContent = "Play 24h";
    btn.classList.remove("active");
  } else {
    state.forecastPlaying = true;
    btn.textContent = "Pause";
    btn.classList.add("active");
    state.forecastTimer = setInterval(() => {
      applyForecastHour((state.forecastHourIdx + 1) % 24, true);
    }, 850);
  }
});

document.getElementById("btn-compute").addEventListener("click", updateUIAndRender);
document.getElementById("btn-play").addEventListener("click", toggleFlightAnimation);

function setCamBtn(id) {
  ["cam-corridor", "cam-overview", "cam-chase"].forEach((bid) => {
    document.getElementById(bid).classList.toggle("active", bid === id);
  });
}
document.getElementById("cam-corridor").addEventListener("click", () => {
  state.cameraMode = "corridor";
  viewer.trackedEntity = undefined;
  setCamBtn("cam-corridor");
  flyCorridor3D();
});
document.getElementById("cam-overview").addEventListener("click", () => {
  state.cameraMode = "overview";
  viewer.trackedEntity = undefined;
  setCamBtn("cam-overview");
  flyOverview();
});
document.getElementById("cam-chase").addEventListener("click", () => {
  state.cameraMode = "chase";
  setCamBtn("cam-chase");
  if (state.isPlaying && layerGroups.droneEntity) {
    viewer.trackedEntity = layerGroups.droneEntity;
  }
});

document.getElementById("btn-export").addEventListener("click", () => {
  if (!state.lastRouteGeoJSON) return;
  const blob = new Blob([JSON.stringify(state.lastRouteGeoJSON, null, 2)], { type: "application/geo+json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "enschede_3d_drone_corridor.geojson";
  a.click();
});

document.getElementById("btn-legend-toggle").addEventListener("click", () => {
  const pop = document.getElementById("map-legend");
  const btn = document.getElementById("btn-legend-toggle");
  const isHidden = pop.classList.toggle("hidden");
  btn.classList.toggle("active", !isHidden);
});

document.getElementById("btn-ai-ask").addEventListener("click", () => {
  runSpatialAssistant(document.getElementById("ai-query-input").value);
});
document.getElementById("ai-query-input").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    runSpatialAssistant(e.target.value);
  }
});
document.querySelectorAll(".chip-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const q = btn.dataset.q || btn.textContent;
    document.getElementById("ai-query-input").value = q;
    runSpatialAssistant(q);
  });
});

document.getElementById("api-fastapi-url").addEventListener("input", syncServiceLinks);
document.getElementById("api-pygeoapi-url").addEventListener("input", syncServiceLinks);
document.getElementById("btn-check-services").addEventListener("click", checkBackendServices);

init();
