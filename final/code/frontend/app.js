const OPEN_METEO_URL =
  "https://api.open-meteo.com/v1/forecast?latitude=52.2276&longitude=6.8714" +
  "&hourly=wind_speed_10m,wind_speed_80m,wind_speed_120m,wind_direction_10m,wind_direction_80m,wind_gusts_10m,precipitation" +
  "&wind_speed_unit=ms&forecast_days=1";

const THREE_DBAG_TILESET =
  "https://3dbag.fsn1.your-objectstorage.com/v20250903/cesium3dtiles/lod22/tileset.json";

const BASEMAPS = {
  voyager: () =>
    new Cesium.UrlTemplateImageryProvider({
      url: "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png",
      subdomains: ["a", "b", "c", "d"],
      credit: "CartoDB Voyager / OpenStreetMap",
    }),
  dark: () =>
    new Cesium.UrlTemplateImageryProvider({
      url: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png",
      subdomains: ["a", "b", "c", "d"],
      credit: "CartoDB Dark Matter / OpenStreetMap",
    }),
  aerial: () =>
    new Cesium.UrlTemplateImageryProvider({
      url: "https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/{z}/{x}/{y}.jpeg",
      credit: "PDOK Luchtfoto HR (Netherlands)",
    }),
  osm: () =>
    new Cesium.OpenStreetMapImageryProvider({
      url: "https://tile.openstreetmap.org/",
    }),
};

const HUBS = {
  ut: { name: "UT / Kennispark", lon: 6.8520, lat: 52.2390, alt: 16, icon: "assets/hub-ut.svg" },
  mst: { name: "MST Lab Pad", lon: 6.8920, lat: 52.2172, alt: 20, icon: "assets/hub-mst.svg" },
};

const HELIPAD = { lon: 6.8892, lat: 52.2152, radiusM: 210, maxAltM: 150 };
const EVENT_NFZ = { lon: 6.8850, lat: 52.2225, radiusM: 220, maxAltM: 140 };
const ALT_LAYERS = [40, 60, 80, 100, 120];
// RDNAPTRANS geoid separation in Enschede: Ellipsoid height = NAP + 43.4 m (matches 3DBAG 3D Tiles natively)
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
  baseLayer: new Cesium.ImageryLayer(BASEMAPS.voyager()),
  baseLayerPicker: false,
  geocoder: false,
  homeButton: true,
  sceneModePicker: false,
  navigationHelpButton: false,
  animation: false,
  timeline: false,
  infoBox: true,
  selectionIndicator: true,
});

viewer.scene.globe.enableLighting = false;
viewer.scene.fog.enabled = true;

function flyOverview() {
  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(6.8714, 52.1995, 3050.0),
    orientation: { heading: 0.0, pitch: Cesium.Math.toRadians(-38.0), roll: 0.0 },
    duration: 1.0,
  });
}

function flyCorridorTilt() {
  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(6.8420, 52.2450, 580.0),
    orientation: {
      heading: Cesium.Math.toRadians(126.0),
      pitch: Cesium.Math.toRadians(-16.0),
      roll: 0.0,
    },
    duration: 1.1,
  });
}

flyOverview();

const state = {
  grid: null,
  tallBuildings: [],
  sensitiveZones: [],
  roadBaseline: null,
  customNfzs: [],
  placingNfz: false,
  activeBasemap: "voyager",
  hourlyWeather: null,
  forecastHourIdx: new Date().getUTCHours(),
  forecastPlaying: false,
  forecastTimer: null,
  weather: { w10: 5.0, w80: 7.5, w120: 9.0, dir80: 255, gusts: 9.8, precip: 0.0, source: "loading", timeStr: "" },
  lastRouteGeoJSON: null,
  currentRoute: null,
  isPlaying: false,
  animProgress: 0,
  animLastTs: 0,
  animHandle: null,
  cameraMode: "overview",
};

const layerGroups = {
  riskImageryLayer: null,
  hubEntities: [],
  wakeEntities: [],
  schoolEntities: [],
  customNfzEntities: [],
  routeEntity: null,
  wallEntity: null,
  compareEntity: null,
  roadEntity: null,
  helipadEntity: null,
  heliEntity: null,
  eventNfzEntity: null,
  droneEntity: null,
  droneShadowEntity: null,
  tetherEntity: null,
  ambulanceEntity: null,
  windCollection: null,
  tileset: null,
};

const windParticles = [];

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
  const width = 32;
  const height = 32;
  const tilingScheme = new Cesium.GeographicTilingScheme();
  return new Cesium.CustomHeightmapTerrainProvider({
    width,
    height,
    tilingScheme,
    callback(x, y, level) {
      const rect = tilingScheme.tileXYToRectangle(x, y, level);
      const heights = new Float32Array(width * height);
      for (let r = 0; r < height; r++) {
        const latRad = rect.north - (r / (height - 1)) * (rect.north - rect.south);
        const lat = Cesium.Math.toDegrees(latRad);
        for (let c = 0; c < width; c++) {
          const lonRad = rect.west + (c / (width - 1)) * (rect.east - rect.west);
          const lon = Cesium.Math.toDegrees(lonRad);
          heights[r * width + c] = sampleGroundNap(lon, lat) + GEOID_OFFSET_M;
        }
      }
      return heights;
    },
  });
}

function switchBasemap(key) {
  if (!BASEMAPS[key]) return;
  state.activeBasemap = key;
  const riskShow = layerGroups.riskImageryLayer ? layerGroups.riskImageryLayer.show : true;
  const riskProvider = layerGroups.riskImageryLayer ? layerGroups.riskImageryLayer.imageryProvider : null;

  viewer.imageryLayers.removeAll(false);
  viewer.imageryLayers.addImageryProvider(BASEMAPS[key]());

  if (riskProvider) {
    layerGroups.riskImageryLayer = viewer.imageryLayers.addImageryProvider(riskProvider);
    layerGroups.riskImageryLayer.show = riskShow;
    layerGroups.riskImageryLayer.alpha = key === "aerial" ? 0.55 : 0.78;
  }

  document.querySelectorAll(".basemap-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.map === key);
  });
}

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

function addStaticHubs() {
  layerGroups.hubEntities.forEach((e) => viewer.entities.remove(e));
  layerGroups.hubEntities = [];

  Object.values(HUBS).forEach((hub, i) => {
    const gEllip = sampleGroundNap(hub.lon, hub.lat) + GEOID_OFFSET_M;
    const ent = viewer.entities.add({
      name: hub.name,
      position: Cesium.Cartesian3.fromDegrees(hub.lon, hub.lat, gEllip + 2.0),
      billboard: {
        image: hub.icon,
        width: 36,
        height: 44,
        verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
      ellipse: {
        semiMajorAxis: 34,
        semiMinorAxis: 34,
        height: gEllip + 0.8,
        material: (i === 0 ? Cesium.Color.DODGERBLUE : Cesium.Color.LIMEGREEN).withAlpha(0.25),
        outline: true,
        outlineColor: i === 0 ? Cesium.Color.DODGERBLUE : Cesium.Color.LIMEGREEN,
      },
      label: {
        text: hub.name,
        font: "600 12px sans-serif",
        pixelOffset: new Cesium.Cartesian2(0, -50),
        fillColor: Cesium.Color.WHITE,
        showBackground: true,
        backgroundColor: Cesium.Color.fromCssColorString("#0f172a").withAlpha(0.88),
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
      material: Cesium.Color.RED.withAlpha(0.15),
      outline: true,
      outlineColor: Cesium.Color.RED.withAlpha(0.85),
    },
  });

  if (layerGroups.heliEntity) viewer.entities.remove(layerGroups.heliEntity);
  layerGroups.heliEntity = viewer.entities.add({
    name: "MST Trauma Helicopter (Lifeliner Active)",
    show: document.getElementById("toggle-helipad").checked,
    position: Cesium.Cartesian3.fromDegrees(HELIPAD.lon, HELIPAD.lat, heliG + 95),
    billboard: {
      image: "assets/helicopter.svg",
      width: 40,
      height: 40,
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
    name: "Temporary Event No-Fly Zone (Stationsplein)",
    position: Cesium.Cartesian3.fromDegrees(EVENT_NFZ.lon, EVENT_NFZ.lat, evG + EVENT_NFZ.maxAltM * 0.5),
    show: document.getElementById("toggle-event-nfz").checked,
    cylinder: {
      length: EVENT_NFZ.maxAltM,
      topRadius: EVENT_NFZ.radiusM,
      bottomRadius: EVENT_NFZ.radiusM,
      material: Cesium.Color.CRIMSON.withAlpha(0.2),
      outline: true,
      outlineColor: Cesium.Color.CRIMSON,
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
        red = 34; grn = 197; blu = 94; alp = 75;
      } else if (val < 5.5) {
        const t = (val - 2.2) / 3.3;
        red = Math.round(234 + t * 15);
        grn = Math.round(179 - t * 64);
        blu = 8;
        alp = 95;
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
  layerGroups.riskImageryLayer.alpha = state.activeBasemap === "aerial" ? 0.55 : 0.78;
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

function buildRoadBaseline() {
  if (!state.roadBaseline) return;
  const coords = state.roadBaseline.coordinates.flatMap(([lon, lat]) => [
    lon, lat, sampleGroundNap(lon, lat) + GEOID_OFFSET_M + 1.8,
  ]);
  layerGroups.roadEntity = viewer.entities.add({
    name: `Ground Ambulance Route (${state.roadBaseline.distance_km} km)`,
    polyline: {
      positions: Cesium.Cartesian3.fromDegreesArrayHeights(coords),
      width: 4,
      material: new Cesium.PolylineDashMaterialProperty({
        color: Cesium.Color.fromCssColorString("#334155"),
        dashLength: 14,
      }),
    },
  });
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

  // Physically, hazardous mechanical wakes do not form in calm winds (< 3.5 m/s)
  if (wind.w80 < 3.5) {
    return [];
  }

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

function isPointClear(lon, lat, agl, origin, dest, wakeBoxes, helipadOn, eventNfzOn) {
  const nearOrigin = haversineM(lon, lat, origin.lon, origin.lat) < 115;
  const nearDest = haversineM(lon, lat, dest.lon, dest.lat) < 115;
  if (!nearOrigin && !nearDest) {
    if (agl < sampleObstacleAgl(lon, lat) + 15.0) return false;
    if (helipadOn && haversineM(lon, lat, HELIPAD.lon, HELIPAD.lat) < HELIPAD.radiusM && agl <= HELIPAD.maxAltM) {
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

// 3D Line-of-Sight path smoothing (eliminates 45-degree grid zig-zags while preserving risk avoidance)
function smoothAndResamplePath(rawPts, origin, dest, wakeBoxes, helipadOn, eventNfzOn, riskWeight) {
  if (rawPts.length <= 2) return rawPts;

  const anchor = [rawPts[0]];
  let i = 0;
  while (i < rawPts.length - 1) {
    let bestJ = i + 1;
    // Allow longer straight chords when riskWeight is low, shorter tighter chords when riskWeight is high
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
        // Prevent shortcutting across high-risk cells when SORA weighting is active
        if (riskWeight > 0.35) {
          const [rr, cc] = lonLatToCell(slon, slat);
          if (state.grid.risk[rr * state.grid.cols + cc] >= 6.0 && a.risk < 5.0 && b.risk < 5.0) {
            clear = false;
            break;
          }
        }
      }
      if (clear) {
        bestJ = j;
        break;
      }
    }
    anchor.push(rawPts[bestJ]);
    i = bestJ;
  }

  // Resample along smoothed legs at ~65m intervals for accurate terrain-following & elevation profile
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
  const last = anchor[anchor.length - 1];
  resampled.push(last);
  return resampled;
}

function solve3DCorridor(wakeBoxes, riskWeightOverride = null, windOverride = null) {
  if (!state.grid) return null;
  const g = state.grid;
  const rows = g.rows, cols = g.cols, layers = ALT_LAYERS.length;

  const dir = document.getElementById("direction-select").value;
  const origin = dir === "ut_to_mst" ? HUBS.ut : HUBS.mst;
  const dest = dir === "ut_to_mst" ? HUBS.mst : HUBS.ut;

  const [sr, sc] = lonLatToCell(origin.lon, origin.lat);
  const [er, ec] = lonLatToCell(dest.lon, dest.lat);
  const sLayer = 1, eLayer = 1;

  const riskWeight = riskWeightOverride !== null
    ? riskWeightOverride
    : parseInt(document.getElementById("risk-weight").value, 10) / 100.0;
  const helipadOn = document.getElementById("toggle-helipad").checked;
  const eventNfzOn = document.getElementById("toggle-event-nfz").checked;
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
    if (eventNfzOn) {
      if (haversineM(lon, lat, EVENT_NFZ.lon, EVENT_NFZ.lat) < EVENT_NFZ.radiusM && alt <= EVENT_NFZ.maxAltM) return true;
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

      // Multi-altitude wind interpolation per layer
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
  const fullPts = [
    { lon: origin.lon, lat: origin.lat, agl: 1.5, groundM: gStart, obsM: 1, ellipAlt: gStart + GEOID_OFFSET_M + 1.5, mslAlt: gStart + 1.5, clearance: 15, risk: 2 },
    ...smoothedRaw,
    { lon: dest.lon, lat: dest.lat, agl: 1.5, groundM: gEnd, obsM: 1, ellipAlt: gEnd + GEOID_OFFSET_M + 1.5, mslAlt: gEnd + 1.5, clearance: 15, risk: 3 },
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

    // VTOL hover-climb uses ~2.8x cruise power; headwind increases cruise power drag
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
  const W = 260, H = 96, padX = 6, padY = 8;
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
    markerHtml = `<line x1="${mx}" y1="${padY}" x2="${mx}" y2="${H - padY}" stroke="#0f172a" stroke-dasharray="2,2" stroke-width="1"/>
                  <circle cx="${mx}" cy="${my}" r="3.5" fill="#0ea5e9" stroke="#ffffff" stroke-width="1.2"/>`;
  }

  svg.innerHTML = `
    <path d="${gndArea}" fill="#cbd5e1" opacity="0.85"/>
    <path d="${obsPath}" fill="none" stroke="#f97316" stroke-width="1.4"/>
    <path d="${fltPath}" fill="none" stroke="#0284c7" stroke-width="2.2"/>
    ${markerHtml}
  `;
}

function updateUIAndRender() {
  const wind = getActiveWind();
  const wakeBoxes = computeWakeZones(wind);
  const droneKey = document.getElementById("drone-select").value;
  const drone = DRONES[droneKey];
  const weatherHold = wind.gusts > drone.maxWind;

  const badge = document.getElementById("status-badge");
  const banner = document.getElementById("weather-banner");
  const modeTag = wind.override ? "SIMULATED WIND" : `Open-Meteo (${state.weather.source})`;
  banner.textContent =
    `${modeTag}: 10m ${wind.w10.toFixed(1)} m/s | 80m ${wind.w80.toFixed(1)} m/s (${wind.dir80} deg) | Gusts ${wind.gusts.toFixed(1)} m/s | Precip ${state.weather.precip} mm`;

  if (weatherHold) {
    badge.textContent = "WEATHER HOLD";
    badge.className = "badge hold";
  } else {
    badge.textContent = "FLIGHT CLEARED";
    badge.className = "badge cleared";
  }

  document.getElementById("w-120").textContent = `${wind.w120.toFixed(1)} m/s (${wind.dir80} deg)`;
  document.getElementById("w-80").textContent = `${wind.w80.toFixed(1)} m/s (${wind.dir80} deg)`;
  document.getElementById("w-10").textContent = `${wind.w10.toFixed(1)} m/s`;
  document.getElementById("w-gust").textContent = `${wind.gusts.toFixed(1)} / ${drone.maxWind} m/s`;

  const route = solve3DCorridor(wakeBoxes, null, wind);
  const naiveRoute = solve3DCorridor([], 0.0, wind);
  state.currentRoute = route;

  ["routeEntity", "wallEntity", "compareEntity", "droneEntity", "droneShadowEntity", "tetherEntity", "ambulanceEntity"].forEach((k) => {
    if (layerGroups[k]) {
      viewer.entities.remove(layerGroups[k]);
      layerGroups[k] = null;
    }
  });
  stopFlightAnimation();

  const roadEtaSec = state.roadBaseline ? state.roadBaseline.eta_seconds : 650;
  document.getElementById("metric-road-time").textContent =
    `Ambulance Baseline: ${Math.floor(roadEtaSec / 60)}m ${roadEtaSec % 60}s`;

  const bigMetric = document.getElementById("metric-flight-time");
  const savedMetric = document.getElementById("metric-time-saved");
  const explainEl = document.getElementById("route-explanation");

  if (!route) {
    bigMetric.textContent = "NO PATH";
    bigMetric.className = "big-metric hold";
    savedMetric.textContent = "Corridor blocked by active exclusion zones";
    explainEl.textContent = "Current no-fly constraints completely block all corridors between UT and MST.";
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
          color: Cesium.Color.fromCssColorString("#94a3b8").withAlpha(0.85),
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
        : new Cesium.PolylineGlowMaterialProperty({ glowPower: 0.25, color: Cesium.Color.DEEPSKYBLUE }),
    },
  });

  layerGroups.wallEntity = viewer.entities.add({
    name: "Corridor Ground Projection Curtain",
    wall: {
      positions,
      maximumHeights: route.points.map((p) => p.ellipAlt),
      minimumHeights: route.points.map((p) => p.groundM + GEOID_OFFSET_M + 0.5),
      material: (weatherHold ? Cesium.Color.RED : Cesium.Color.DEEPSKYBLUE).withAlpha(0.14),
    },
  });

  state.lastRouteGeoJSON = {
    type: "FeatureCollection",
    features: [{
      type: "Feature",
      properties: {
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
    explainEl.textContent = `Flight grounded: gusts (${wind.gusts.toFixed(1)} m/s) exceed ${drone.name}'s ${drone.maxWind} m/s threshold. Ground ambulance remains fastest safe option (${Math.floor(roadEtaSec / 60)}m ${roadEtaSec % 60}s).`;
  } else {
    const savedSec = roadEtaSec - flightSec;
    bigMetric.textContent = `${Math.floor(flightSec / 60)}m ${flightSec % 60}s`;
    bigMetric.className = "big-metric";
    savedMetric.textContent = savedSec > 0
      ? `${Math.floor(savedSec / 60)}m ${savedSec % 60}s faster than road (${Math.round((savedSec / roadEtaSec) * 100)}%)`
      : "Road transport competitive";

    const helipadNote = document.getElementById("toggle-helipad").checked ? "skirts the active MST helipad buffer, " : "";
    const eventNote = document.getElementById("toggle-event-nfz").checked ? "detours around the Stationsplein event zone, " : "";
    const wakeNote = wakeBoxes.length === 0 ? "calm air (no building wakes active)" : `${wakeBoxes.length} scaled building wakes active`;
    explainEl.textContent =
      `Smoothed 3D corridor averages ${route.avgAlt.toFixed(0)} m AGL (${route.minClearance.toFixed(1)} m above obstacles), ${helipadNote}${eventNote}accounts for ${wakeNote}, and cuts high-risk overflight by ${dropRisk.toFixed(1)}% vs. the naive path.`;
  }

  document.getElementById("m-dist").textContent = `${route.distKm.toFixed(2)} km`;
  document.getElementById("m-alt").textContent = `${route.avgAlt.toFixed(0)} m AGL`;
  document.getElementById("m-clear").textContent = `${route.minClearance.toFixed(1)} m`;
  document.getElementById("m-highrisk").textContent = `${route.highRiskPct.toFixed(1)}%`;
  document.getElementById("m-risk-gain").textContent = dropRisk > 0 ? `-${dropRisk.toFixed(1)}% overflight` : "Optimal";
  document.getElementById("m-wakes").textContent = wakeBoxes.length === 0 ? "0 (calm air)" : `${wakeBoxes.length} active`;
  const windSign = physics.avgWindDelta >= 0 ? "+" : "";
  document.getElementById("m-wind-eff").textContent = `${windSign}${physics.avgWindDelta.toFixed(1)} m/s`;
  document.getElementById("m-sora").textContent =
    route.highRiskPct < 8 ? "LOW" : route.highRiskPct < 20 ? "MEDIUM" : "ELEVATED";

  drawElevationProfile(route.points, null);

  const p0 = route.points[0];
  const p1 = route.points[1] || p0;
  const initHdg = bearingDeg(p0.lon, p0.lat, p1.lon, p1.lat);
  const g0 = p0.groundM + GEOID_OFFSET_M;

  layerGroups.droneEntity = viewer.entities.add({
    name: `${drone.name} (Medical VTOL)`,
    position: Cesium.Cartesian3.fromDegrees(p0.lon, p0.lat, p0.ellipAlt),
    billboard: {
      image: "assets/drone.svg",
      width: 54,
      height: 54,
      rotation: -Cesium.Math.toRadians(initHdg),
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    },
    label: {
      text: `${Math.round(p0.agl)} m AGL`,
      font: "600 11px sans-serif",
      pixelOffset: new Cesium.Cartesian2(0, -34),
      fillColor: Cesium.Color.WHITE,
      showBackground: true,
      backgroundColor: Cesium.Color.fromCssColorString("#0284c7"),
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    },
  });

  layerGroups.droneShadowEntity = viewer.entities.add({
    position: Cesium.Cartesian3.fromDegrees(p0.lon, p0.lat, g0 + 0.6),
    ellipse: {
      semiMajorAxis: 20,
      semiMinorAxis: 20,
      height: g0 + 0.6,
      material: Cesium.Color.DEEPSKYBLUE.withAlpha(0.28),
      outline: true,
      outlineColor: Cesium.Color.CYAN,
    },
  });

  layerGroups.tetherEntity = viewer.entities.add({
    polyline: {
      positions: Cesium.Cartesian3.fromDegreesArrayHeights([p0.lon, p0.lat, g0 + 0.6, p0.lon, p0.lat, p0.ellipAlt]),
      width: 2,
      material: new Cesium.PolylineDashMaterialProperty({ color: Cesium.Color.CYAN, dashLength: 8 }),
    },
  });

  if (state.roadBaseline && state.roadBaseline.coordinates.length >= 2) {
    const dir = document.getElementById("direction-select").value;
    const roadPts = dir === "ut_to_mst" ? state.roadBaseline.coordinates : [...state.roadBaseline.coordinates].reverse();
    const [alon, alat] = roadPts[0];
    const ag = sampleGroundNap(alon, alat) + GEOID_OFFSET_M;
    layerGroups.ambulanceEntity = viewer.entities.add({
      name: "Ground Ambulance (Road Baseline)",
      position: Cesium.Cartesian3.fromDegrees(alon, alat, ag + 12),
      billboard: {
        image: "assets/ambulance.svg",
        width: 34,
        height: 34,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
      label: {
        text: "Ambulance",
        font: "600 10px sans-serif",
        pixelOffset: new Cesium.Cartesian2(0, -22),
        fillColor: Cesium.Color.BLACK,
        showBackground: true,
        backgroundColor: Cesium.Color.GOLD.withAlpha(0.9),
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
  document.getElementById("btn-play").textContent = "Launch 3D Drone Simulation";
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
  document.getElementById("btn-play").textContent = "Stop 3D Simulation";
  document.getElementById("flight-hud").classList.remove("hidden");

  if (state.cameraMode === "chase" && layerGroups.droneEntity) {
    viewer.trackedEntity = layerGroups.droneEntity;
  }

  const pts = state.currentRoute.points;
  const physics = state.currentRoute.physics;
  const drone = DRONES[document.getElementById("drone-select").value];
  const wind = getActiveWind();
  const windToRad = ((wind.dir80 + 180) % 360) * (Math.PI / 180);
  const dir = document.getElementById("direction-select").value;
  const roadPts = state.roadBaseline
    ? (dir === "ut_to_mst" ? state.roadBaseline.coordinates : [...state.roadBaseline.coordinates].reverse())
    : [];
  const roadEtaSec = state.roadBaseline ? state.roadBaseline.eta_seconds : 650;
  const speedRatio = physics.totalSec / Math.max(1, roadEtaSec);
  const simDurationMs = 18000;

  function step(now) {
    if (!state.isPlaying) return;
    const dt = Math.min(100, now - state.animLastTs);
    state.animLastTs = now;
    state.animProgress += dt / simDurationMs;

    const ambProgress = Math.min(1.0, state.animProgress * speedRatio);
    if (state.animProgress >= 1.0) {
      state.animProgress = 1.0;
      const ambPct = Math.round(ambProgress * 100);
      document.getElementById("flight-progress-text").textContent = `Drone Arrived: 100% | Ambulance: ${ambPct}%`;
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
    document.getElementById("flight-progress-text").textContent = `Drone: ${Math.round(state.animProgress * 100)}% | Ambulance: ${ambPct}%`;
    drawElevationProfile(pts, state.animProgress);

    state.animHandle = requestAnimationFrame(step);
  }
  state.animHandle = requestAnimationFrame(step);
}

// Click-on-map Custom No-Fly Zone handler (picks terrain ray cleanly)
const mapClickHandler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
mapClickHandler.setInputAction((movement) => {
  if (!state.placingNfz) return;
  const ray = viewer.camera.getPickRay(movement.position);
  const cartesian = ray ? viewer.scene.globe.pick(ray, viewer.scene) : null;
  if (!cartesian) return;
  const carto = Cesium.Cartographic.fromCartesian(cartesian);
  const lon = Cesium.Math.toDegrees(carto.longitude);
  const lat = Cesium.Math.toDegrees(carto.latitude);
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

  state.placingNfz = false;
  document.getElementById("btn-place-nfz").classList.remove("active");
  document.getElementById("btn-place-nfz").textContent = "Drop Custom No-Fly Zone";
  document.getElementById("cesiumContainer").classList.remove("placing-cursor");
  updateUIAndRender();
}, Cesium.ScreenSpaceEventType.LEFT_CLICK);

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

async function fetchWithTimeout(url, timeoutMs = 3500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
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
  const slider = document.getElementById("forecast-hour");
  const lbl = document.getElementById("forecast-time-label");
  if (slider) slider.value = String(safeIdx);
  if (lbl) lbl.textContent = state.weather.timeStr || `+${safeIdx}h`;
  if (rerender) updateUIAndRender();
}

function initWindParticles() {
  if (!state.grid) return;
  layerGroups.windCollection = viewer.scene.primitives.add(new Cesium.PolylineCollection());
  const b = state.grid.wgs84_bounds;
  for (let i = 0; i < 32; i++) {
    const lon = b.min_lon + Math.random() * (b.max_lon - b.min_lon);
    const lat = b.min_lat + Math.random() * (b.max_lat - b.min_lat);
    const alt = 115 + Math.random() * 35;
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

    // 1. Orbit MST Trauma Helicopter when active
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

    // 2. Drift 3D Wind Streamlines continuously along active wind vector
    if (layerGroups.windCollection && state.grid) {
      const showParticles = document.getElementById("toggle-wind-particles").checked;
      layerGroups.windCollection.show = showParticles;
      if (showParticles) {
        const wind = getActiveWind();
        const downwindRad = ((wind.dir80 + 180) % 360) * (Math.PI / 180);
        const speedVis = Math.max(25.0, wind.w80 * 28.0); // visible m/s stream speed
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
    // With AHN CustomHeightmapTerrainProvider (NAP + 43.4m), 3DBAG sits flush on terrain natively
    const tileset = await Cesium.Cesium3DTileset.fromUrl(THREE_DBAG_TILESET);
    tileset.style = new Cesium.Cesium3DTileStyle({
      color: {
        conditions: [
          ["${b3_h_nok} === undefined || ${b3_h_nok} === null || ${b3_h_maaiveld} === undefined || ${b3_h_maaiveld} === null", "color('#cbd5e1', 0.86)"],
          ["(${b3_h_nok} - ${b3_h_maaiveld}) >= 22", "color('#fb923c', 0.92)"],
          ["(${b3_h_nok} - ${b3_h_maaiveld}) >= 12", "color('#60a5fa', 0.88)"],
          ["true", "color('#cbd5e1', 0.86)"],
        ],
      },
    });

    viewer.scene.primitives.add(tileset);
    layerGroups.tileset = tileset;
    tileset.show = document.getElementById("toggle-3dbag").checked;
  } catch (err) {
    console.warn("3DBAG 3D Tiles unavailable:", err);
  }
}

async function init() {
  try {
    const [grid, tall, sens, road] = await Promise.all([
      fetch("data/corridor_grid.json").then((r) => r.json()),
      fetch("data/tall_buildings.json").then((r) => r.json()),
      fetch("data/sensitive_zones.json").then((r) => r.json()),
      fetch("data/road_baseline.json").then((r) => r.json()),
    ]);
    state.grid = grid;
    state.tallBuildings = tall;
    state.sensitiveZones = sens;
    state.roadBaseline = road;

    // Attach real AHN elevation terrain so 3DBAG, heatmap, roads, and corridors share exact datum
    viewer.terrainProvider = createAHNTerrainProvider();

    await loadCachedWeather();
    addStaticHubs();
    buildRoadBaseline();
    buildSensitiveMarkers();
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

// Event bindings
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
  document.getElementById("risk-weight-label").textContent = `${e.target.value}% Risk`;
});
document.getElementById("risk-weight").addEventListener("change", updateUIAndRender);
document.getElementById("direction-select").addEventListener("change", updateUIAndRender);
document.getElementById("drone-select").addEventListener("change", updateUIAndRender);

document.getElementById("toggle-helipad").addEventListener("change", (e) => {
  if (layerGroups.helipadEntity) layerGroups.helipadEntity.show = e.target.checked;
  if (layerGroups.heliEntity) layerGroups.heliEntity.show = e.target.checked;
  updateUIAndRender();
});

document.getElementById("forecast-hour").addEventListener("input", (e) => {
  applyForecastHour(parseInt(e.target.value, 10), true);
});

document.getElementById("btn-forecast-play").addEventListener("click", () => {
  const btn = document.getElementById("btn-forecast-play");
  if (state.forecastPlaying) {
    state.forecastPlaying = false;
    clearInterval(state.forecastTimer);
    btn.textContent = "Play 24h Wind";
    btn.classList.remove("active");
  } else {
    state.forecastPlaying = true;
    btn.textContent = "Pause 24h";
    btn.classList.add("active");
    state.forecastTimer = setInterval(() => {
      const nextIdx = (state.forecastHourIdx + 1) % 24;
      applyForecastHour(nextIdx, true);
    }, 850);
  }
});
document.getElementById("toggle-event-nfz").addEventListener("change", (e) => {
  if (layerGroups.eventNfzEntity) layerGroups.eventNfzEntity.show = e.target.checked;
  updateUIAndRender();
});
document.getElementById("btn-place-nfz").addEventListener("click", () => {
  state.placingNfz = !state.placingNfz;
  const btn = document.getElementById("btn-place-nfz");
  btn.classList.toggle("active", state.placingNfz);
  btn.textContent = state.placingNfz ? "Click Map to Place..." : "Drop Custom No-Fly Zone";
  document.getElementById("cesiumContainer").classList.toggle("placing-cursor", state.placingNfz);
});
document.getElementById("btn-clear-nfz").addEventListener("click", () => {
  layerGroups.customNfzEntities.forEach((e) => viewer.entities.remove(e));
  layerGroups.customNfzEntities = [];
  state.customNfzs = [];
  document.getElementById("custom-nfz-count").textContent = "0";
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
document.getElementById("toggle-risk-grid").addEventListener("change", (e) => {
  if (layerGroups.riskImageryLayer) layerGroups.riskImageryLayer.show = e.target.checked;
});
document.getElementById("toggle-wakes").addEventListener("change", (e) => {
  layerGroups.wakeEntities.forEach((ent) => { ent.show = e.target.checked; });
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

document.getElementById("btn-compute").addEventListener("click", updateUIAndRender);
document.getElementById("btn-play").addEventListener("click", toggleFlightAnimation);

function setCamBtn(id) {
  ["cam-overview", "cam-corridor", "cam-chase"].forEach((bid) => {
    document.getElementById(bid).classList.toggle("active", bid === id);
  });
}

document.getElementById("cam-overview").addEventListener("click", () => {
  state.cameraMode = "overview";
  viewer.trackedEntity = undefined;
  setCamBtn("cam-overview");
  flyOverview();
});
document.getElementById("cam-corridor").addEventListener("click", () => {
  state.cameraMode = "corridor";
  viewer.trackedEntity = undefined;
  setCamBtn("cam-corridor");
  flyCorridorTilt();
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

init();
