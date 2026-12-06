const OPEN_METEO_URL =
  "https://api.open-meteo.com/v1/forecast?latitude=52.2276&longitude=6.8714" +
  "&hourly=wind_speed_10m,wind_speed_80m,wind_speed_120m,wind_direction_10m,wind_direction_80m,wind_gusts_10m,precipitation" +
  "&wind_speed_unit=ms&forecast_days=1";

const THREE_DBAG_TILESET =
  "https://3dbag.fsn1.your-objectstorage.com/v20250903/cesium3dtiles/lod22/tileset.json";

const HUBS = {
  ut: { name: "UT / Kennispark", lon: 6.8520, lat: 52.2390, alt: 18 },
  mst: { name: "MST Lab Pad", lon: 6.8920, lat: 52.2172, alt: 25 },
};

const HELIPAD = { lon: 6.8892, lat: 52.2152, radiusM: 210, maxAltM: 150 };

const DRONES = {
  avy_aera: { name: "Avy Aera VTOL", maxWind: 12.5, speed: 20.0 },
  rigitech_eiger: { name: "RigiTech Eiger", maxWind: 15.0, speed: 24.0 },
};

const ALT_LAYERS = [40, 60, 80, 100, 120];
const EVENT_NFZ = { lon: 6.8850, lat: 52.2225, radiusM: 220, maxAltM: 140 };

Cesium.Ion.defaultAccessToken = "";

const viewer = new Cesium.Viewer("cesiumContainer", {
  baseLayer: new Cesium.ImageryLayer(
    new Cesium.OpenStreetMapImageryProvider({ url: "https://tile.openstreetmap.org/" })
  ),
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

viewer.camera.flyTo({
  destination: Cesium.Cartesian3.fromDegrees(6.8714, 52.2015, 3100.0),
  orientation: {
    heading: Cesium.Math.toRadians(0.0),
    pitch: Cesium.Math.toRadians(-40.0),
    roll: 0.0,
  },
});

const state = {
  grid: null,
  tallBuildings: [],
  sensitiveZones: [],
  roadBaseline: null,
  weather: { w10: 5.0, w80: 7.5, w120: 9.0, dir80: 255, gusts: 9.8, precip: 0.0, source: "loading" },
  lastRouteGeoJSON: null,
  isPlaying: false,
  animProgress: 0,
  animHandle: null,
  cameraMode: "overview",
};

const layerGroups = {
  riskEntities: [],
  wakeEntities: [],
  schoolEntities: [],
  routeEntity: null,
  roadEntity: null,
  helipadEntity: null,
  eventNfzEntity: null,
  droneEntity: null,
  tileset: null,
};

function haversineM(lon1, lat1, lon2, lat2) {
  const R = 6371000;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dp = ((lat2 - lat1) * Math.PI) / 180;
  const dl = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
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
  Object.values(HUBS).forEach((hub, i) => {
    viewer.entities.add({
      name: hub.name,
      position: Cesium.Cartesian3.fromDegrees(hub.lon, hub.lat, hub.alt),
      point: {
        pixelSize: 13,
        color: i === 0 ? Cesium.Color.DODGERBLUE : Cesium.Color.LIMEGREEN,
        outlineColor: Cesium.Color.WHITE,
        outlineWidth: 2,
      },
      label: {
        text: hub.name,
        font: "12px sans-serif",
        pixelOffset: new Cesium.Cartesian2(0, -20),
        fillColor: Cesium.Color.WHITE,
        showBackground: true,
        backgroundColor: Cesium.Color.fromCssColorString("#0f172a").withAlpha(0.85),
      },
    });
  });

  layerGroups.helipadEntity = viewer.entities.add({
    name: "MST Trauma Helipad Exclusion (210 m)",
    position: Cesium.Cartesian3.fromDegrees(HELIPAD.lon, HELIPAD.lat, 75),
    cylinder: {
      length: HELIPAD.maxAltM,
      topRadius: HELIPAD.radiusM,
      bottomRadius: HELIPAD.radiusM,
      material: Cesium.Color.RED.withAlpha(0.18),
      outline: true,
      outlineColor: Cesium.Color.RED,
    },
  });

  layerGroups.eventNfzEntity = viewer.entities.add({
    name: "Temporary Event No-Fly Zone (Stationsplein)",
    position: Cesium.Cartesian3.fromDegrees(EVENT_NFZ.lon, EVENT_NFZ.lat, 70),
    show: false,
    cylinder: {
      length: EVENT_NFZ.maxAltM,
      topRadius: EVENT_NFZ.radiusM,
      bottomRadius: EVENT_NFZ.radiusM,
      material: Cesium.Color.CRIMSON.withAlpha(0.22),
      outline: true,
      outlineColor: Cesium.Color.CRIMSON,
    },
  });
}

function buildRiskOverlay() {
  if (!state.grid) return;
  const g = state.grid;
  const dLon = (g.wgs84_bounds.max_lon - g.wgs84_bounds.min_lon) / g.cols;
  const dLat = (g.wgs84_bounds.max_lat - g.wgs84_bounds.min_lat) / g.rows;

  // Render sampled 200 m visual patches (4x4 merge) inside suspendEvents for fast startup
  viewer.entities.suspendEvents();
  try {
    for (let r = 0; r < g.rows - 3; r += 4) {
      for (let c = 0; c < g.cols - 3; c += 4) {
        const idx = r * g.cols + c;
        const riskVal = g.risk[idx];
        let color;
        if (riskVal < 2.2) color = Cesium.Color.fromCssColorString("#22c55e").withAlpha(0.22);
        else if (riskVal < 5.5) color = Cesium.Color.fromCssColorString("#facc15").withAlpha(0.25);
        else color = Cesium.Color.fromCssColorString("#ef4444").withAlpha(0.32);

        const west = g.wgs84_bounds.min_lon + c * dLon;
        const east = west + 4 * dLon;
        const north = g.wgs84_bounds.max_lat - r * dLat;
        const south = north - 4 * dLat;

        const ent = viewer.entities.add({
          rectangle: {
            coordinates: Cesium.Rectangle.fromDegrees(west, south, east, north),
            material: color,
            height: g.ground_m[idx] + 0.5,
          },
        });
        layerGroups.riskEntities.push(ent);
      }
    }
  } finally {
    viewer.entities.resumeEvents();
  }
}

function buildSensitiveMarkers() {
  state.sensitiveZones.forEach((z) => {
    const ent = viewer.entities.add({
      name: `${z.name} (${z.category})`,
      position: Cesium.Cartesian3.fromDegrees(z.lon, z.lat, 45),
      show: false,
      point: {
        pixelSize: 8,
        color: z.category === "hospital" ? Cesium.Color.MAGENTA : Cesium.Color.ORANGE,
        outlineColor: Cesium.Color.WHITE,
        outlineWidth: 1.5,
      },
      label: {
        text: z.name,
        font: "10.5px sans-serif",
        pixelOffset: new Cesium.Cartesian2(0, -14),
        fillColor: Cesium.Color.WHITE,
        showBackground: true,
        backgroundColor: Cesium.Color.BLACK.withAlpha(0.7),
        distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 2200),
      },
    });
    layerGroups.schoolEntities.push(ent);
  });
}

function buildRoadBaseline() {
  if (!state.roadBaseline) return;
  const coords = state.roadBaseline.coordinates.flatMap(([lon, lat]) => [lon, lat, 38]);
  layerGroups.roadEntity = viewer.entities.add({
    name: `Ground Ambulance Route (${state.roadBaseline.distance_km} km)`,
    polyline: {
      positions: Cesium.Cartesian3.fromDegreesArrayHeights(coords),
      width: 4,
      material: new Cesium.PolylineDashMaterialProperty({
        color: Cesium.Color.fromCssColorString("#1e293b"),
        dashLength: 14,
      }),
    },
  });
}

function computeWakeZones() {
  layerGroups.wakeEntities.forEach((e) => viewer.entities.remove(e));
  layerGroups.wakeEntities = [];

  // Wind "from" meteorological degrees -> downwind direction is +180 deg
  const downwindRad = ((state.weather.dir80 + 180) % 360) * (Math.PI / 180);
  const showWakes = document.getElementById("toggle-wakes").checked;
  const wakeBoxes = [];

  // Render wake plumes for top 35 tallest buildings
  state.tallBuildings.slice(0, 35).forEach((b) => {
    const wakeLenM = Math.min(180, b.height_m * 2.5);
    const dx = Math.sin(downwindRad) * (wakeLenM * 0.55);
    const dy = Math.cos(downwindRad) * (wakeLenM * 0.55);
    const dLon = dx / (111320 * Math.cos((b.lat * Math.PI) / 180));
    const dLat = dy / 110540;
    const wLon = b.lon + dLon;
    const wLat = b.lat + dLat;
    const topAlt = b.height_m + 18;

    wakeBoxes.push({ lon: wLon, lat: wLat, radiusM: wakeLenM * 0.45, maxAltM: topAlt });

    const ent = viewer.entities.add({
      name: `Downwind Wake Zone (${b.height_m} m tower)`,
      show: showWakes,
      position: Cesium.Cartesian3.fromDegrees(wLon, wLat, b.ground_m + topAlt * 0.5),
      orientation: Cesium.Transforms.headingPitchRollQuaternion(
        Cesium.Cartesian3.fromDegrees(wLon, wLat, b.ground_m),
        new Cesium.HeadingPitchRoll(downwindRad, 0, 0)
      ),
      box: {
        dimensions: new Cesium.Cartesian3(38, wakeLenM, topAlt),
        material: Cesium.Color.ORANGE.withAlpha(0.32),
        outline: true,
        outlineColor: Cesium.Color.DARKORANGE,
      },
    });
    layerGroups.wakeEntities.push(ent);
  });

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

function solve3DCorridor(wakeBoxes) {
  if (!state.grid) return null;
  const g = state.grid;
  const rows = g.rows, cols = g.cols, layers = ALT_LAYERS.length;

  const dir = document.getElementById("direction-select").value;
  const origin = dir === "ut_to_mst" ? HUBS.ut : HUBS.mst;
  const dest = dir === "ut_to_mst" ? HUBS.mst : HUBS.ut;

  const [sr, sc] = lonLatToCell(origin.lon, origin.lat);
  const [er, ec] = lonLatToCell(dest.lon, dest.lat);
  const sLayer = 1, eLayer = 1; // 60m AGL departure/arrival layer

  const riskWeight = parseInt(document.getElementById("risk-weight").value, 10) / 100.0;
  const helipadOn = document.getElementById("toggle-helipad").checked;
  const eventNfzOn = document.getElementById("toggle-event-nfz").checked;

  const totalNodes = rows * cols * layers;
  const gScore = new Float32Array(totalNodes).fill(1e12);
  const parent = new Int32Array(totalNodes).fill(-1);
  const closed = new Uint8Array(totalNodes);
  const wakeHitCount = new Uint8Array(totalNodes);

  const idxOf = (r, c, l) => (l * rows + r) * cols + c;
  const startIdx = idxOf(sr, sc, sLayer);
  const goalIdx = idxOf(er, ec, eLayer);

  const windFromRad = (state.weather.dir80 * Math.PI) / 180;
  const windVecX = -Math.sin(windFromRad) * state.weather.w80;
  const windVecY = -Math.cos(windFromRad) * state.weather.w80;

  function isBlocked(r, c, l) {
    const alt = ALT_LAYERS[l];
    const cellIdx = r * cols + c;
    const obsH = g.max_obs_m[cellIdx];
    // Require 15m vertical clearance above buildings/trees (relax at exact origin/dest pads)
    const isEndpoint = (Math.abs(r - sr) <= 2 && Math.abs(c - sc) <= 2) || (Math.abs(r - er) <= 2 && Math.abs(c - ec) <= 2);
    if (!isEndpoint && alt < obsH + 15.0) return true;

    const [lon, lat] = cellCenter(r, c);
    if (helipadOn && !isEndpoint) {
      const dHeli = haversineM(lon, lat, HELIPAD.lon, HELIPAD.lat);
      if (dHeli < HELIPAD.radiusM && alt <= HELIPAD.maxAltM) return true;
    }
    if (eventNfzOn) {
      const dEv = haversineM(lon, lat, EVENT_NFZ.lon, EVENT_NFZ.lat);
      if (dEv < EVENT_NFZ.radiusM && alt <= EVENT_NFZ.maxAltM) return true;
    }
    return false;
  }

  function wakePenalty(r, c, l) {
    const alt = ALT_LAYERS[l];
    const [lon, lat] = cellCenter(r, c);
    for (let i = 0; i < wakeBoxes.length; i++) {
      const wb = wakeBoxes[i];
      if (alt <= wb.maxAltM && haversineM(lon, lat, wb.lon, wb.lat) < wb.radiusM) {
        return 1;
      }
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
      const stepDist = dirs[d][3];
      const cellRisk = g.risk[nr * cols + nc];
      const wakePen = wakePenalty(nr, nc, nl);

      // Headwind penalty along motion vector
      const moveX = dirs[d][1];
      const moveY = -dirs[d][0];
      const norm = Math.hypot(moveX, moveY) || 1;
      const tailwind = (moveX / norm) * windVecX + (moveY / norm) * windVecY;
      const windCost = Math.max(0, -tailwind * 2.2);

      const distFactor = (1.15 - riskWeight * 0.7) * stepDist;
      const riskFactor = riskWeight * (cellRisk * 16.0);
      const stepCost = distFactor + riskFactor + wakePen * 180.0 + windCost;

      const cand = curG + stepCost;
      if (cand < gScore[nIdx]) {
        gScore[nIdx] = cand;
        parent[nIdx] = cur;
        wakeHitCount[nIdx] = wakePen;
        const h = Math.hypot((er - nr) * 50, (ec - nc) * 50) * (1.15 - riskWeight * 0.7);
        heap.push([cand + h, nIdx]);
      }
    }
  }

  // Reconstruct path
  const rawPts = [];
  let cur = goalIdx;
  if (parent[goalIdx] === -1) return null;
  while (cur !== -1) {
    const l = Math.floor(cur / (rows * cols));
    const rem = cur % (rows * cols);
    const r = Math.floor(rem / cols);
    const c = rem % cols;
    const [lon, lat] = cellCenter(r, c);
    const ground = g.ground_m[r * cols + c];
    const obs = g.max_obs_m[r * cols + c];
    const agl = ALT_LAYERS[l];
    rawPts.push({ lon, lat, agl, absAlt: ground + agl, clearance: agl - obs, risk: g.risk[r * cols + c] });
    cur = parent[cur];
  }
  rawPts.reverse();

  // Prepend ground takeoff and append landing descent
  const gStart = g.ground_m[sr * cols + sc];
  const gEnd = g.ground_m[er * cols + ec];
  const fullPts = [
    { lon: origin.lon, lat: origin.lat, agl: origin.alt, absAlt: gStart + origin.alt, clearance: 15, risk: 2 },
    ...rawPts,
    { lon: dest.lon, lat: dest.lat, agl: dest.alt, absAlt: gEnd + dest.alt, clearance: 15, risk: 3 },
  ];

  // Metrics
  let distM = 0;
  let minClear = 999;
  let highRiskCount = 0;
  let altSum = 0;
  for (let i = 1; i < fullPts.length; i++) {
    const a = fullPts[i - 1], b = fullPts[i];
    distM += Math.hypot(haversineM(a.lon, a.lat, b.lon, b.lat), b.absAlt - a.absAlt);
  }
  rawPts.forEach((p) => {
    if (p.clearance < minClear) minClear = p.clearance;
    if (p.risk >= 6.5) highRiskCount += 1;
    altSum += p.agl;
  });

  return {
    points: fullPts,
    distKm: distM / 1000.0,
    avgAlt: altSum / Math.max(1, rawPts.length),
    minClearance: Math.max(0, minClear),
    highRiskPct: (highRiskCount / Math.max(1, rawPts.length)) * 100.0,
    wakesAvoided: wakeBoxes.length,
  };
}

function updateUIAndRender() {
  const wakeBoxes = computeWakeZones();
  const droneKey = document.getElementById("drone-select").value;
  const drone = DRONES[droneKey];

  const useSimGust = document.getElementById("toggle-gust-sim").checked;
  const activeGust = useSimGust ? parseFloat(document.getElementById("gust-slider").value) : state.weather.gusts;
  const weatherHold = activeGust > drone.maxWind;

  const badge = document.getElementById("status-badge");
  const banner = document.getElementById("weather-banner");
  const modeTag = useSimGust ? "SIMULATED GUST" : `Open-Meteo (${state.weather.source})`;
  banner.textContent =
    `${modeTag}: 10m ${state.weather.w10} m/s | 80m ${state.weather.w80} m/s (${state.weather.dir80} deg) | Gusts ${activeGust.toFixed(1)} m/s | Precip ${state.weather.precip} mm`;

  if (weatherHold) {
    badge.textContent = "WEATHER HOLD";
    badge.className = "badge hold";
  } else {
    badge.textContent = "FLIGHT CLEARED";
    badge.className = "badge cleared";
  }

  document.getElementById("w-120").textContent = `${state.weather.w120} m/s (${state.weather.dir80} deg)`;
  document.getElementById("w-80").textContent = `${state.weather.w80} m/s (${state.weather.dir80} deg)`;
  document.getElementById("w-10").textContent = `${state.weather.w10} m/s`;
  document.getElementById("w-gust").textContent = `${activeGust.toFixed(1)} / ${drone.maxWind} m/s`;

  const route = solve3DCorridor(wakeBoxes);
  if (layerGroups.routeEntity) {
    viewer.entities.remove(layerGroups.routeEntity);
    layerGroups.routeEntity = null;
  }
  if (layerGroups.droneEntity) {
    viewer.entities.remove(layerGroups.droneEntity);
    layerGroups.droneEntity = null;
  }
  stopFlightAnimation();

  const roadEtaSec = state.roadBaseline ? state.roadBaseline.eta_seconds : 650;
  const roadMin = Math.floor(roadEtaSec / 60);
  const roadSec = roadEtaSec % 60;
  document.getElementById("metric-road-time").textContent = `Ambulance Baseline: ${roadMin}m ${roadSec}s`;

  const bigMetric = document.getElementById("metric-flight-time");
  const savedMetric = document.getElementById("metric-time-saved");

  if (!route) {
    bigMetric.textContent = "NO PATH";
    bigMetric.className = "big-metric hold";
    savedMetric.textContent = "All corridors blocked by constraints";
    return;
  }

  // Headwind projection along overall corridor bearing
  const dir = document.getElementById("direction-select").value;
  const bearingRad = dir === "ut_to_mst" ? Math.atan2(0.0388, -0.0228) : Math.atan2(-0.0388, 0.0228);
  const windToRad = ((state.weather.dir80 + 180) % 360) * (Math.PI / 180);
  const tailwindMs = state.weather.w80 * Math.cos(windToRad - bearingRad);
  const effSpeed = Math.max(8.0, drone.speed + tailwindMs * 0.65);
  const flightSec = Math.round((route.distKm * 1000) / effSpeed) + 35; // +35s climb/descent

  const posFlat = route.points.flatMap((p) => [p.lon, p.lat, p.absAlt]);
  layerGroups.routeEntity = viewer.entities.add({
    name: "Optimal 3D Medical Drone Corridor",
    polyline: {
      positions: Cesium.Cartesian3.fromDegreesArrayHeights(posFlat),
      width: 5,
      material: weatherHold
        ? new Cesium.PolylineDashMaterialProperty({ color: Cesium.Color.RED, dashLength: 10 })
        : Cesium.Color.DEEPSKYBLUE,
    },
  });

  state.lastRouteGeoJSON = {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: {
          aircraft: drone.name,
          status: weatherHold ? "WEATHER_HOLD" : "FLIGHT_CLEARED",
          distance_km: Number(route.distKm.toFixed(2)),
          flight_seconds: flightSec,
          avg_altitude_agl_m: Number(route.avgAlt.toFixed(1)),
          min_clearance_m: Number(route.minClearance.toFixed(1)),
          high_risk_overflight_pct: Number(route.highRiskPct.toFixed(1)),
        },
        geometry: {
          type: "LineString",
          coordinates: route.points.map((p) => [p.lon, p.lat, Number(p.absAlt.toFixed(1))]),
        },
      },
    ],
  };

  if (weatherHold) {
    bigMetric.textContent = "WEATHER HOLD";
    bigMetric.className = "big-metric hold";
    savedMetric.textContent = `Gusts exceed ${drone.maxWind} m/s limit; dispatch ambulance`;
  } else {
    const fMin = Math.floor(flightSec / 60);
    const fSec = flightSec % 60;
    const savedSec = roadEtaSec - flightSec;
    bigMetric.textContent = `${fMin}m ${fSec}s`;
    bigMetric.className = "big-metric";
    savedMetric.textContent =
      savedSec > 0
        ? `${Math.floor(savedSec / 60)}m ${savedSec % 60}s faster than road (${Math.round((savedSec / roadEtaSec) * 100)}%)`
        : "Road transport competitive";
  }

  document.getElementById("m-dist").textContent = `${route.distKm.toFixed(2)} km`;
  document.getElementById("m-alt").textContent = `${route.avgAlt.toFixed(0)} m AGL`;
  document.getElementById("m-clear").textContent = `${route.minClearance.toFixed(1)} m`;
  document.getElementById("m-highrisk").textContent = `${route.highRiskPct.toFixed(1)}%`;
  document.getElementById("m-wakes").textContent = `${route.wakesAvoided} active`;
  const windSign = tailwindMs >= 0 ? "+" : "";
  document.getElementById("m-wind-eff").textContent = `${windSign}${tailwindMs.toFixed(1)} m/s`;
  const soraLabel = route.highRiskPct < 8 ? "LOW" : route.highRiskPct < 20 ? "MEDIUM" : "ELEVATED";
  document.getElementById("m-sora").textContent = soraLabel;

  // Spawn drone marker at start
  const p0 = route.points[0];
  layerGroups.droneEntity = viewer.entities.add({
    name: `${drone.name} (Simulated)`,
    position: Cesium.Cartesian3.fromDegrees(p0.lon, p0.lat, p0.absAlt),
    point: { pixelSize: 12, color: Cesium.Color.CYAN, outlineColor: Cesium.Color.WHITE, outlineWidth: 2 },
    label: {
      text: `${Math.round(p0.agl)} m AGL`,
      font: "11px sans-serif",
      pixelOffset: new Cesium.Cartesian2(0, -18),
      fillColor: Cesium.Color.WHITE,
      showBackground: true,
      backgroundColor: Cesium.Color.fromCssColorString("#0284c7"),
    },
  });
  state.currentPoints = route.points;
}

function stopFlightAnimation() {
  state.isPlaying = false;
  if (state.animHandle) cancelAnimationFrame(state.animHandle);
  state.animHandle = null;
  document.getElementById("btn-play").textContent = "Play 3D Flight Simulation";
  viewer.trackedEntity = undefined;
}

function toggleFlightAnimation() {
  if (!state.currentPoints || state.currentPoints.length < 2) return;
  if (state.isPlaying) {
    stopFlightAnimation();
    return;
  }
  state.isPlaying = true;
  state.animProgress = 0;
  document.getElementById("btn-play").textContent = "Stop 3D Simulation";
  if (state.cameraMode === "chase" && layerGroups.droneEntity) {
    viewer.trackedEntity = layerGroups.droneEntity;
  }

  const pts = state.currentPoints;
  function step() {
    if (!state.isPlaying) return;
    state.animProgress += 0.004;
    if (state.animProgress >= 1.0) {
      state.animProgress = 1.0;
      document.getElementById("flight-progress-text").textContent = "Arrived: 100%";
      stopFlightAnimation();
      return;
    }
    const exact = state.animProgress * (pts.length - 1);
    const i = Math.floor(exact);
    const t = exact - i;
    const a = pts[i], b = pts[Math.min(i + 1, pts.length - 1)];
    const lon = a.lon + (b.lon - a.lon) * t;
    const lat = a.lat + (b.lat - a.lat) * t;
    const absAlt = a.absAlt + (b.absAlt - a.absAlt) * t;
    const agl = a.agl + (b.agl - a.agl) * t;

    layerGroups.droneEntity.position = Cesium.Cartesian3.fromDegrees(lon, lat, absAlt);
    layerGroups.droneEntity.label.text = `${Math.round(agl)} m AGL`;
    document.getElementById("flight-progress-text").textContent = `In Flight: ${Math.round(state.animProgress * 100)}%`;

    state.animHandle = requestAnimationFrame(step);
  }
  state.animHandle = requestAnimationFrame(step);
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
    const h = fb.hourly;
    const idx = Math.min(new Date().getUTCHours(), h.time.length - 1);
    state.weather = {
      w10: h.wind_speed_10m[idx],
      w80: h.wind_speed_80m[idx],
      w120: h.wind_speed_120m[idx],
      dir80: h.wind_direction_80m[idx],
      gusts: h.wind_gusts_10m[idx],
      precip: h.precipitation[idx],
      source: "cached",
    };
  } catch (_) {}
}

async function loadLiveWeather() {
  try {
    const res = await fetchWithTimeout(OPEN_METEO_URL, 3500);
    if (!res.ok) return;
    const data = await res.json();
    const h = data.hourly;
    const idx = Math.min(new Date().getUTCHours(), h.time.length - 1);
    state.weather = {
      w10: h.wind_speed_10m[idx],
      w80: h.wind_speed_80m[idx],
      w120: h.wind_speed_120m[idx],
      dir80: h.wind_direction_80m[idx],
      gusts: h.wind_gusts_10m[idx],
      precip: h.precipitation[idx],
      source: "live",
    };
    updateUIAndRender();
  } catch (err) {
    console.warn("Live Open-Meteo fetch timed out or failed; keeping cached weather.", err);
  }
}

async function init() {
  try {
    addStaticHubs();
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

    await loadCachedWeather();
    buildRoadBaseline();
    buildSensitiveMarkers();
    updateUIAndRender();

    // Defer dense grid rectangles and remote fetches so initial render is instant
    setTimeout(() => {
      buildRiskOverlay();
      loadLiveWeather();
    }, 50);

    try {
      layerGroups.tileset = await Cesium.Cesium3DTileset.fromUrl(THREE_DBAG_TILESET);
      viewer.scene.primitives.add(layerGroups.tileset);
      layerGroups.tileset.show = document.getElementById("toggle-3dbag").checked;
    } catch (err) {
      console.warn("3DBAG 3D Tiles unavailable:", err);
    }
  } catch (err) {
    console.error("Twin initialization failed:", err);
    const badge = document.getElementById("status-badge");
    const banner = document.getElementById("weather-banner");
    if (badge) {
      badge.textContent = "INIT ERROR";
      badge.className = "badge hold";
    }
    if (banner) {
      banner.textContent = `Initialization error: ${err.message || err}`;
    }
  }
}

// Event bindings
document.getElementById("risk-weight").addEventListener("input", (e) => {
  document.getElementById("risk-weight-label").textContent = `${e.target.value}% Risk`;
});
document.getElementById("risk-weight").addEventListener("change", updateUIAndRender);
document.getElementById("direction-select").addEventListener("change", updateUIAndRender);
document.getElementById("drone-select").addEventListener("change", updateUIAndRender);

document.getElementById("toggle-helipad").addEventListener("change", (e) => {
  if (layerGroups.helipadEntity) layerGroups.helipadEntity.show = e.target.checked;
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

document.getElementById("toggle-3dbag").addEventListener("change", (e) => {
  if (layerGroups.tileset) layerGroups.tileset.show = e.target.checked;
});
document.getElementById("toggle-risk-grid").addEventListener("change", (e) => {
  layerGroups.riskEntities.forEach((ent) => { ent.show = e.target.checked; });
});
document.getElementById("toggle-wakes").addEventListener("change", (e) => {
  layerGroups.wakeEntities.forEach((ent) => { ent.show = e.target.checked; });
});
document.getElementById("toggle-schools").addEventListener("change", (e) => {
  layerGroups.schoolEntities.forEach((ent) => { ent.show = e.target.checked; });
});
document.getElementById("toggle-road").addEventListener("change", (e) => {
  if (layerGroups.roadEntity) layerGroups.roadEntity.show = e.target.checked;
});

document.getElementById("btn-compute").addEventListener("click", updateUIAndRender);
document.getElementById("btn-play").addEventListener("click", toggleFlightAnimation);

document.getElementById("cam-overview").addEventListener("click", () => {
  state.cameraMode = "overview";
  viewer.trackedEntity = undefined;
  document.getElementById("cam-overview").classList.add("active");
  document.getElementById("cam-chase").classList.remove("active");
  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(6.8714, 52.2015, 3100.0),
    orientation: { heading: 0, pitch: Cesium.Math.toRadians(-40.0), roll: 0 },
  });
});

document.getElementById("cam-chase").addEventListener("click", () => {
  state.cameraMode = "chase";
  document.getElementById("cam-chase").classList.add("active");
  document.getElementById("cam-overview").classList.remove("active");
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
