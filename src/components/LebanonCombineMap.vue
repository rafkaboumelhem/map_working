<template>
  <div class="map-container">
    <div class="controls" @keydown.esc="closeAllSuggest()">
      <div class="sel">
        Selected district:
        <b>{{ lastDistrict?.name ?? "None (click a district or use dropdown)" }}</b>
      </div>

      <!-- ✅ District dropdown (All Lebanon OR one district) -->
      <div class="district-row">
        <label class="district-label">District</label>
        <select class="district-select" v-model="selectedDistrictId" @change="onDistrictDropdownChange">
          <option value="">All Lebanon</option>
          <option v-for="d in districtsList" :key="String(d.id)" :value="String(d.id)">
            {{ d.name }}
          </option>
        </select>

        <button class="ghost" type="button" @click="clearDistrictSelection">
          Clear
        </button>
      </div>

      <!-- ✅ Global Search -->
      <div
        class="gsearch"
        @keydown.down.prevent="gMove(1)"
        @keydown.up.prevent="gMove(-1)"
        @keydown.enter.prevent="gEnter()"
      >
        <input
          v-model="gq"
          placeholder="Search Lebanon: city, restaurant, place..."
          @focus="onFocusGlobal"
          @blur="onBlurGlobal"
        />
        <button class="gbtn" type="button" @click="runGlobalSearchExplicit(gq)" :disabled="gLoading">
          {{ gLoading ? "Searching..." : "Search" }}
        </button>

        <div v-if="gOpen && gResults.length" class="gsuggest" role="listbox">
          <div
            v-for="(r, i) in gResults"
            :key="r.key"
            class="gs-item"
            :class="{ active: i === gActiveIdx }"
            role="option"
            @mousedown.prevent="pickGlobal(r)"
          >
            <div class="gs-title">{{ r.title }}</div>
            <div class="gs-sub">{{ r.subtitle }}</div>
          </div>
        </div>
      </div>

      <!-- ✅ Category chips -->
      <div class="chips">
        <button
          v-for="c in CATEGORIES"
          :key="c.key"
          class="chip"
          :class="{ active: activeCategory === c.key }"
          :disabled="categoryLoading"
          @click="toggleCategory(c.key)"
        >
          {{ c.label }}
        </button>

        <button class="chip ghost" :disabled="categoryLoading" @click="clearCategory()">
          Clear
        </button>
      </div>

      <!-- ✅ Directions -->
      <div class="directions">
        <div class="input-wrap">
          <input
            v-model="startPointText"
            placeholder="Start (lat,lon or place)"
            @focus="startFocused = true"
            @blur="onBlurStart"
            @keydown.down.prevent="startMove(1)"
            @keydown.up.prevent="startMove(-1)"
            @keydown.enter.prevent="startEnter()"
          />
          <div v-if="startFocused && startSuggestions.length" class="suggestions" role="listbox">
            <div
              v-for="(s, i) in startSuggestions"
              :key="s.id"
              class="suggestion-item"
              :class="{ active: i === startActiveIdx }"
              role="option"
              @mousedown.prevent="selectStart(s)"
            >
              <div class="s-title">{{ s.label }}</div>
              <div v-if="s.sub" class="s-sub">{{ s.sub }}</div>
            </div>
          </div>
        </div>

        <div class="input-wrap">
          <input
            v-model="endPointText"
            placeholder="End (lat,lon or place)"
            @focus="endFocused = true"
            @blur="onBlurEnd"
            @keydown.down.prevent="endMove(1)"
            @keydown.up.prevent="endMove(-1)"
            @keydown.enter.prevent="endEnter()"
          />
          <div v-if="endFocused && endSuggestions.length" class="suggestions" role="listbox">
            <div
              v-for="(s, i) in endSuggestions"
              :key="s.id"
              class="suggestion-item"
              :class="{ active: i === endActiveIdx }"
              role="option"
              @mousedown.prevent="selectEnd(s)"
            >
              <div class="s-title">{{ s.label }}</div>
              <div v-if="s.sub" class="s-sub">{{ s.sub }}</div>
            </div>
          </div>
        </div>

        <button @click="showRoute">Show Route</button>

        <div class="route-tools">
          <button class="ghost" type="button" @click="swapStartEnd">Swap A ↔ B</button>

          <label class="seg">
            <input type="radio" value="driving" v-model="routeProfile" />
            Car
          </label>

          <label class="seg">
            <input type="radio" value="walking" v-model="routeProfile" />
            Walk
          </label>
        </div>

        <div v-if="routeInfo" class="route-info">
          <b>{{ fmtKm(routeInfo.distance_m) }}</b> • <b>{{ fmtDuration(routeInfo.duration_s) }}</b>
        </div>
      </div>

      <div class="hint">
        Tip: choose a district from dropdown to filter Restaurants/Hotels/etc.
      </div>
    </div>

    <div ref="mapEl" class="map" />
  </div>
</template>

<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from "vue";
import maplibregl, { Map as MLMap } from "maplibre-gl";
import type { FeatureCollection, Feature, Point, Polygon, MultiPolygon } from "geojson";

const mapEl = ref<HTMLDivElement | null>(null);
let map: MLMap | null = null;

// ✅ your file lives in public/geo/
const DISTRICTS_URL = "/geo/geoBoundaries-LBN-ADM2_simplified.geojson";

// -------------------- TYPES --------------------
type GlobalResult = {
  key: string;
  type: "place" | "poi";
  title: string;
  subtitle: string;
  lng: number;
  lat: number;
  osmType?: "node" | "way" | "relation";
  osmId?: number;
};

type DistrictGeom = {
  id: string | number;
  name: string;
  geometry: Polygon | MultiPolygon;
  bbox: [[number, number], [number, number]];
};

type Suggestion = {
  id: string;
  label: string;
  sub?: string;
  lng: number;
  lat: number;
};

// -------------------- CONSTANTS --------------------
const LBN_BBOX: [number, number, number, number] = [35.08, 33.03, 36.62, 34.69];

// District layer ids
const DISTRICTS_SRC = "districts-src";
const DISTRICTS_FILL = "districts-fill";
const DISTRICTS_LINE = "districts-line";

// Route layers/sources
const ROUTE_SRC = "route-source";
const ROUTE_LAYER = "route-layer";

// Category POIs (Lebanon-wide or district-wide)
const CHIP_SRC = "chip-pois";
const CHIP_LAYER = "chip-pois-layer";
const CHIP_LABELS = "chip-pois-labels";

const CATEGORIES = [
  { key: "restaurants", label: "Restaurants" },
  { key: "hotels", label: "Hotels" },
  { key: "museums", label: "Museums" },
  { key: "hospitals", label: "Hospitals" },
  { key: "pharmacies", label: "Pharmacies" },
  { key: "atms", label: "ATMs" },
  { key: "transit", label: "Transit" },
] as const;

// -------------------- UI STATE --------------------
const startPointText = ref("");
const endPointText = ref("");

// ✅ Current selected district geom (used for filtering)
const lastDistrict = ref<DistrictGeom | null>(null);

// ✅ Dropdown state
const selectedDistrictId = ref<string>(""); // "" = All Lebanon
const districtsList = ref<Array<{ id: string | number; name: string }>>([]);

// -------------------- ROUTE MODE + INFO --------------------
const routeProfile = ref<"driving" | "walking">("driving");
const routeInfo = ref<{ distance_m: number; duration_s: number } | null>(null);
let suppressStartEndWatch = false;

// -------------------- CATEGORY STATE --------------------
const activeCategory = ref<string | null>(null);
const categoryLoading = ref(false);

// -------------------- GLOBAL SEARCH STATE --------------------
const gq = ref("");
const gResults = ref<GlobalResult[]>([]);
const gOpen = ref(false);
const gActiveIdx = ref(0);
const gLoading = ref(false);
let gTimer: any = null;

// Optional: marker + popup for global search picks
let globalMarker: maplibregl.Marker | null = null;
let globalPopup: maplibregl.Popup | null = null;

// -------------------- AUTOCOMPLETE STATE (Directions) --------------------
const startSuggestions = ref<Suggestion[]>([]);
const endSuggestions = ref<Suggestion[]>([]);

const startCoords = ref<{ lng: number; lat: number } | null>(null);
const endCoords = ref<{ lng: number; lat: number } | null>(null);

const startFocused = ref(false);
const endFocused = ref(false);

const startActiveIdx = ref(0);
const endActiveIdx = ref(0);

let startTimer: any = null;
let endTimer: any = null;

// -------------------- LEBANON MASK + DISTRICT LOOKUP --------------------
let lebanonDistrictGeoms: Array<Polygon | MultiPolygon> = [];
const districtsById = new Map<string | number, DistrictGeom>();

function isInsideLebanon(lng: number, lat: number) {
  for (const g of lebanonDistrictGeoms) {
    if (pointInPolygon([lng, lat], g)) return true;
  }
  return false;
}

// -------------------- HELPERS --------------------
function escapeOverpass(s: string) {
  return s.replace(/["\\]/g, "");
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => {
    switch (c) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      case "'":
        return "&#039;";
      default:
        return c;
    }
  });
}

async function overpass(query: string, signal?: AbortSignal) {
  const res = await fetch("https://overpass-api.de/api/interpreter", {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=UTF-8" },
    body: query,
    signal,
  });

  const text = await res.text();

  if (!res.ok) {
    console.error("Overpass HTTP error:", res.status, text.slice(0, 300));
    throw new Error(`Overpass error: ${res.status}`);
  }

  const head = text.trim().slice(0, 50).toLowerCase();
  if (head.startsWith("<!doctype") || head.startsWith("<html") || head.startsWith("<")) {
    console.error("Overpass returned HTML:", text.slice(0, 300));
    throw new Error("Overpass returned HTML (rate-limit/server error). Try again.");
  }

  return JSON.parse(text);
}

async function fetchGeoJSON(url: string): Promise<FeatureCollection> {
  const res = await fetch(url, { cache: "no-store" });
  const text = await res.text();

  if (!res.ok) {
    console.error("GeoJSON HTTP error:", res.status, url, text.slice(0, 200));
    throw new Error(`Failed to load ${url} (${res.status})`);
  }

  const head = text.trim().slice(0, 50).toLowerCase();
  if (head.startsWith("<!doctype") || head.startsWith("<html") || head.startsWith("<")) {
    console.error("Expected GeoJSON but got HTML from:", url, text.slice(0, 200));
    throw new Error(`Expected GeoJSON but got HTML from ${url}. Check file path.`);
  }

  return JSON.parse(text) as FeatureCollection;
}

function bboxFromFeatureCollection(fc: FeatureCollection): [[number, number], [number, number]] | null {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;

  const push = (x: number, y: number) => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };

  const walk = (c: any) => {
    if (!c) return;
    if (typeof c[0] === "number" && typeof c[1] === "number") {
      push(c[0], c[1]);
      return;
    }
    if (Array.isArray(c)) c.forEach(walk);
  };

  for (const f of fc.features) {
    if (!f.geometry) continue;
    // @ts-ignore
    walk(f.geometry.coordinates);
  }

  if (!isFinite(minX) || !isFinite(minY) || !isFinite(maxX) || !isFinite(maxY)) return null;
  return [
    [minX, minY],
    [maxX, maxY],
  ];
}

type LngLat = [number, number];

function pointInRing(pt: LngLat, ring: LngLat[]) {
  const [x, y] = pt;
  let inside = false;

  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i];
    const b = ring[j];
    if (!a || !b) continue;

    const xi = a[0],
      yi = a[1];
    const xj = b[0],
      yj = b[1];

    const intersect = (yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }

  return inside;
}

function pointInPolygon(pt: LngLat, geom: Polygon | MultiPolygon) {
  if (geom.type === "Polygon") {
    const outer = geom.coordinates?.[0] as any as LngLat[] | undefined;
    return !!outer && pointInRing(pt, outer);
  }
  for (const poly of geom.coordinates) {
    const outer = poly?.[0] as any as LngLat[] | undefined;
    if (outer && pointInRing(pt, outer)) return true;
  }
  return false;
}

function getDistrictName(props: any) {
  return props?.name || props?.NAME_2 || props?.ADM2_EN || props?.shapeName || props?.NAME || "District";
}

// -------------------- FORMATTING --------------------
function fmtDuration(sec: number) {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function fmtKm(meters: number) {
  const km = meters / 1000;
  return km >= 10 ? `${km.toFixed(0)} km` : `${km.toFixed(1)} km`;
}

// -------------------- DISTRICT SELECTION (MAP + DROPDOWN) --------------------
let activeDistrictIdOnMap: string | number | null = null;

function setActiveDistrictOnMap(id: string | number | null) {
  if (!map) return;

  if (activeDistrictIdOnMap !== null) {
    map.setFeatureState({ source: DISTRICTS_SRC, id: activeDistrictIdOnMap }, { active: false });
  }
  activeDistrictIdOnMap = id;

  if (activeDistrictIdOnMap !== null) {
    map.setFeatureState({ source: DISTRICTS_SRC, id: activeDistrictIdOnMap }, { active: true });
  }
}

function clearDistrictSelection() {
  selectedDistrictId.value = "";
  lastDistrict.value = null;
  setActiveDistrictOnMap(null);

  // If category is active, re-load it for all Lebanon
  if (activeCategory.value) toggleCategory(activeCategory.value);

  // remove district highlight only; keep chips
}

function onDistrictDropdownChange() {
  if (!selectedDistrictId.value) {
    clearDistrictSelection();
    return;
  }

  const d = districtsById.get(selectedDistrictId.value) || districtsById.get(Number(selectedDistrictId.value));
  if (!d || !map) return;

  lastDistrict.value = d;
  setActiveDistrictOnMap(d.id);

  map.fitBounds([d.bbox[0][0], d.bbox[0][1], d.bbox[1][0], d.bbox[1][1]], { padding: 60, maxZoom: 12 });

  // If a category is already active, reload it filtered to district
  if (activeCategory.value) toggleCategory(activeCategory.value);
}

// -------------------- LAYERS ORDER --------------------
function bringOverlaysToFront() {
  if (!map) return;
  if (map.getLayer(CHIP_LAYER)) map.moveLayer(CHIP_LAYER);
  if (map.getLayer(CHIP_LABELS)) map.moveLayer(CHIP_LABELS);
  if (map.getLayer(ROUTE_LAYER)) map.moveLayer(ROUTE_LAYER);
}

// -------------------- LOAD DISTRICTS + BUILD DROPDOWN --------------------
async function loadDistricts() {
  if (!map) return;

  const fc = await fetchGeoJSON(DISTRICTS_URL);

  // Lebanon mask
  lebanonDistrictGeoms = (fc.features || [])
    .map((f: any) => f?.geometry)
    .filter((g: any) => g && (g.type === "Polygon" || g.type === "MultiPolygon"));

  // ensure IDs + collect district list
  districtsById.clear();
  const list: Array<{ id: string | number; name: string }> = [];

  fc.features.forEach((f: any, i: number) => {
    if (f.id == null) f.id = i;
    if (!f.properties) f.properties = {};
    if (f.properties.id == null) f.properties.id = f.id;

    const id = f.id as string | number;
    const name = getDistrictName(f.properties);

    // bbox for single feature
    const one: FeatureCollection = { type: "FeatureCollection", features: [f] };
    const bb = bboxFromFeatureCollection(one);
    if (!bb) return;

    const geom = f.geometry as Polygon | MultiPolygon;
    const d: DistrictGeom = { id, name, geometry: geom, bbox: bb };
    districtsById.set(String(id), d);
    districtsById.set(id, d);

    list.push({ id, name });
  });

  // sort dropdown alphabetically
  list.sort((a, b) => a.name.localeCompare(b.name));
  districtsList.value = list;

  const bounds = bboxFromFeatureCollection(fc);

  if (!map.getSource(DISTRICTS_SRC)) {
    map.addSource(DISTRICTS_SRC, {
      type: "geojson",
      data: fc,
      promoteId: "id",
    });

    map.addLayer({
      id: DISTRICTS_FILL,
      type: "fill",
      source: DISTRICTS_SRC,
      paint: {
        "fill-color": ["case", ["boolean", ["feature-state", "active"], false], "#2563eb", "#22c55e"],
        "fill-opacity": ["case", ["boolean", ["feature-state", "active"], false], 0.22, 0.12],
      },
    });

    map.addLayer({
      id: DISTRICTS_LINE,
      type: "line",
      source: DISTRICTS_SRC,
      paint: {
        "line-color": "#0f172a",
        "line-width": ["case", ["boolean", ["feature-state", "active"], false], 3.0, 1.6],
        "line-opacity": 0.9,
      },
    });

    // ✅ click district still works + syncs dropdown
    map.on("click", DISTRICTS_FILL, (e) => {
      const f = e.features?.[0] as any;
      if (!f?.geometry) return;

      const id = (f.id ?? f.properties?.id) as string | number;
      setActiveDistrictOnMap(id);

      const d = districtsById.get(String(id));
      if (!d) return;

      lastDistrict.value = d;
      selectedDistrictId.value = String(id);

      map!.fitBounds([d.bbox[0][0], d.bbox[0][1], d.bbox[1][0], d.bbox[1][1]], { padding: 60, maxZoom: 12 });

      // reload active category filtered to district
      if (activeCategory.value) toggleCategory(activeCategory.value);

      bringOverlaysToFront();
    });

    map.on("mouseenter", DISTRICTS_FILL, () => (map!.getCanvas().style.cursor = "pointer"));
    map.on("mouseleave", DISTRICTS_FILL, () => (map!.getCanvas().style.cursor = ""));
  }

  if (bounds) {
    map.fitBounds([bounds[0][0], bounds[0][1], bounds[1][0], bounds[1][1]], { padding: 30, maxZoom: 9 });
  }

  bringOverlaysToFront();
}

// -------------------- POPUP --------------------
let selectedPopup: maplibregl.Popup | null = null;

function showPopup(lng: number, lat: number, title: string, subtitle?: string) {
  if (!map) return;
  selectedPopup?.remove();
  selectedPopup = new maplibregl.Popup({ offset: 14, closeButton: true, closeOnClick: false })
    .setLngLat([lng, lat])
    .setHTML(`<b>${escapeHtml(title)}</b>${subtitle ? `<br/>${escapeHtml(subtitle)}` : ""}`)
    .addTo(map);
}

// -------------------- MARKERS (ROUTE) --------------------
let startMarker: maplibregl.Marker | null = null;
let endMarker: maplibregl.Marker | null = null;

function makePinEl(bg: string, label: string) {
  const el = document.createElement("div");
  el.style.width = "28px";
  el.style.height = "28px";
  el.style.borderRadius = "999px";
  el.style.background = bg;
  el.style.border = "3px solid white";
  el.style.boxShadow = "0 8px 16px rgba(0,0,0,0.25)";
  el.style.display = "flex";
  el.style.alignItems = "center";
  el.style.justifyContent = "center";
  el.style.color = "white";
  el.style.fontWeight = "800";
  el.style.fontSize = "14px";
  el.style.userSelect = "none";
  el.textContent = label;
  return el;
}

function setStartMarker(lng: number, lat: number) {
  if (!map) return;
  if (!startMarker) startMarker = new maplibregl.Marker({ element: makePinEl("#10b981", "A") });
  startMarker.setLngLat([lng, lat]).addTo(map);
}

function setEndMarker(lng: number, lat: number) {
  if (!map) return;
  if (!endMarker) endMarker = new maplibregl.Marker({ element: makePinEl("#ef4444", "B") });
  endMarker.setLngLat([lng, lat]).addTo(map);
}

function clearMarkers() {
  startMarker?.remove();
  endMarker?.remove();
  startMarker = null;
  endMarker = null;
}

// -------------------- ROUTE SWAP --------------------
function swapStartEnd() {
  suppressStartEndWatch = true;

  const tText = startPointText.value;
  startPointText.value = endPointText.value;
  endPointText.value = tText;

  const tCoords = startCoords.value;
  startCoords.value = endCoords.value;
  endCoords.value = tCoords;

  suppressStartEndWatch = false;

  if (startCoords.value) setStartMarker(startCoords.value.lng, startCoords.value.lat);
  else startMarker?.remove();

  if (endCoords.value) setEndMarker(endCoords.value.lng, endCoords.value.lat);
  else endMarker?.remove();

  routeInfo.value = null;
}

// -------------------- GLOBAL SEARCH --------------------
const photonCache = new Map<string, GlobalResult[]>();
const overpassCache = new Map<string, GlobalResult[]>();
let photonAbort: AbortController | null = null;
let overpassAbort: AbortController | null = null;

function onFocusGlobal() {
  gOpen.value = true;
  if (gq.value.trim().length >= 2) runGlobalSuggestFast(gq.value);
}

function onBlurGlobal() {
  setTimeout(() => (gOpen.value = false), 120);
}

function gMove(delta: number) {
  if (!gResults.value.length) return;
  const n = gResults.value.length;
  let i = gActiveIdx.value + delta;
  if (i < 0) i = n - 1;
  if (i >= n) i = 0;
  gActiveIdx.value = i;
}

function gEnter() {
  const picked = gResults.value[gActiveIdx.value];
  if (picked) pickGlobal(picked);
  else runGlobalSearchExplicit(gq.value);
}

function showGlobalPick(r: GlobalResult) {
  if (!map) return;

  globalPopup?.remove();
  globalPopup = new maplibregl.Popup({ offset: 14, closeButton: true, closeOnClick: false })
    .setLngLat([r.lng, r.lat])
    .setHTML(`<b>${escapeHtml(r.title)}</b><br/>${escapeHtml(r.subtitle)}`)
    .addTo(map);

  if (!globalMarker) globalMarker = new maplibregl.Marker({ color: "#2563eb" });
  globalMarker.setLngLat([r.lng, r.lat]).addTo(map);

  map.flyTo({ center: [r.lng, r.lat], zoom: 14, essential: true });
}

function pickGlobal(r: GlobalResult) {
  gq.value = r.title;
  gOpen.value = false;
  gResults.value = [];
  gActiveIdx.value = 0;
  showGlobalPick(r);
}

function formatPhotonLabel(props: any): { label: string; sub?: string } {
  const name = String(props?.name ?? props?.street ?? props?.housenumber ?? "").trim();
  const parts: string[] = [];

  const housenumber = props?.housenumber;
  const street = props?.street;
  const city = props?.city || props?.town || props?.village;
  const state = props?.state;
  const country = props?.country;

  const main = name || [housenumber, street].filter(Boolean).join(" ").trim() || "Unknown place";
  if (street && !main.toLowerCase().includes(String(street).toLowerCase())) parts.push(street);
  if (city) parts.push(city);
  if (state) parts.push(state);
  if (typeof country === "string" && country.length > 0) parts.push(country);

  const sub = parts.filter(Boolean).join(" • ");
  return { label: main, sub: sub || undefined };
}

async function photonGlobalSuggest(query: string): Promise<GlobalResult[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const key = q.toLowerCase();
  const cached = photonCache.get(key);
  if (cached) return cached;

  photonAbort?.abort();
  photonAbort = new AbortController();

  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q + " Lebanon")}&limit=7&bbox=${LBN_BBOX.join(
    ","
  )}`;

  try {
    const res = await fetch(url, { signal: photonAbort.signal });
    const text = await res.text();
    if (!res.ok) return [];
    if (text.trim().startsWith("<")) return [];

    const data = JSON.parse(text);
    const feats = data?.features ?? [];

    const out: GlobalResult[] = [];
    for (const f of feats) {
      const [lng, lat] = f?.geometry?.coordinates ?? [];
      if (typeof lng !== "number" || typeof lat !== "number") continue;

      if (lebanonDistrictGeoms.length && !isInsideLebanon(lng, lat)) continue;

      const props = f?.properties ?? {};
      const lbl = formatPhotonLabel(props);

      out.push({
        key: `photon:${props?.osm_id ?? props?.id ?? `${lng},${lat}`}`,
        type: "place",
        title: lbl.label,
        subtitle: lbl.sub ?? "Place",
        lng,
        lat,
      });
    }

    photonCache.set(key, out);
    return out;
  } catch (e: any) {
    if (e?.name === "AbortError") return [];
    return [];
  }
}

async function overpassNameSearch(query: string): Promise<GlobalResult[]> {
  const q = query.trim();
  if (q.length < 3) return [];

  const key = q.toLowerCase();
  const cached = overpassCache.get(key);
  if (cached) return cached;

  overpassAbort?.abort();
  overpassAbort = new AbortController();

  const escaped = escapeOverpass(q);

  const op = `
[out:json][timeout:25];
(
  node["name"~"${escaped}",i](${LBN_BBOX[1]},${LBN_BBOX[0]},${LBN_BBOX[3]},${LBN_BBOX[2]});
  way ["name"~"${escaped}",i](${LBN_BBOX[1]},${LBN_BBOX[0]},${LBN_BBOX[3]},${LBN_BBOX[2]});
  relation["name"~"${escaped}",i](${LBN_BBOX[1]},${LBN_BBOX[0]},${LBN_BBOX[3]},${LBN_BBOX[2]});
);
out center 20;
`.trim();

  try {
    const data = await overpass(op, overpassAbort.signal);
    const els = data?.elements ?? [];

    const out: GlobalResult[] = [];
    for (const e of els) {
      const tags = e.tags ?? {};
      const name = String(tags.name ?? "").trim();
      const lng = e.lon ?? e.center?.lon;
      const lat = e.lat ?? e.center?.lat;
      if (!name || typeof lng !== "number" || typeof lat !== "number") continue;

      if (lebanonDistrictGeoms.length && !isInsideLebanon(lng, lat)) continue;

      const kind = tags.amenity || tags.tourism || tags.shop || tags.leisure || tags.office || "POI";
      const addr = [tags["addr:street"], tags["addr:city"] || tags["addr:district"] || tags["addr:suburb"]]
        .filter(Boolean)
        .join(" • ");

      out.push({
        key: `osm:${e.type}:${e.id}`,
        type: "poi",
        title: name,
        subtitle: addr ? `${kind} • ${addr}` : String(kind),
        lng,
        lat,
        osmType: e.type,
        osmId: e.id,
      });
    }

    const seen = new Set<string>();
    const uniq = out.filter((r) => {
      const k = `${r.title}:${r.lng.toFixed(6)}:${r.lat.toFixed(6)}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });

    const final = uniq.slice(0, 10);
    overpassCache.set(key, final);
    return final;
  } catch (e: any) {
    if (e?.name === "AbortError") return [];
    return [];
  }
}

async function runGlobalSuggestFast(query: string) {
  const q = query.trim();
  if (q.length < 2) {
    gResults.value = [];
    return;
  }
  const places = await photonGlobalSuggest(q);
  gResults.value = places.slice(0, 10);
  gActiveIdx.value = 0;
  gOpen.value = true;
}

async function runGlobalSearchExplicit(query: string) {
  const q = String(query ?? "").trim();
  if (q.length < 2) {
    gResults.value = [];
    return;
  }

  gLoading.value = true;
  try {
    const places = await photonGlobalSuggest(q);
    const pois = await overpassNameSearch(q);
    gResults.value = [...pois, ...places].slice(0, 10);
    gActiveIdx.value = 0;
    gOpen.value = true;
  } finally {
    gLoading.value = false;
  }
}

watch(gq, () => {
  clearTimeout(gTimer);
  gTimer = setTimeout(() => {
    if (!gOpen.value) gOpen.value = true;
    runGlobalSuggestFast(gq.value);
  }, 180);
});

// -------------------- DIRECTIONS AUTOCOMPLETE --------------------
function parseLatLon(input: string): { lng: number; lat: number } | null {
  const p = input.trim();
  const m = p.match(/^\s*(-?\d+\.?\d*)\s*,\s*(-?\d+\.?\d*)\s*$/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (!isFinite(lat) || !isFinite(lng)) return null;
  return { lng, lat };
}

async function photonSuggest(q: string): Promise<Suggestion[]> {
  const query = q.trim();
  if (query.length < 3) return [];

  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(query + " Lebanon")}&limit=7&bbox=${LBN_BBOX.join(
    ","
  )}`;

  try {
    const res = await fetch(url);
    const text = await res.text();
    if (!res.ok) return [];
    if (text.trim().startsWith("<")) return [];
    const data = JSON.parse(text);
    const feats = data?.features ?? [];

    const out: Suggestion[] = [];
    for (const f of feats) {
      const [lng, lat] = f?.geometry?.coordinates ?? [];
      if (typeof lng !== "number" || typeof lat !== "number") continue;

      if (lebanonDistrictGeoms.length && !isInsideLebanon(lng, lat)) continue;

      const props = f?.properties ?? {};
      const lbl = formatPhotonLabel(props);
      out.push({
        id: String(props?.osm_id ?? props?.id ?? `${lng},${lat}`),
        label: lbl.label,
        sub: lbl.sub,
        lng,
        lat,
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function photonGeocodeOne(q: string): Promise<{ lng: number; lat: number } | null> {
  const query = q.trim();
  if (query.length < 2) return null;

  const urls = [
    `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=1&bbox=${LBN_BBOX.join(",")}`,
    `https://photon.komoot.io/api/?q=${encodeURIComponent(query + " Lebanon")}&limit=1&bbox=${LBN_BBOX.join(",")}`,
  ];

  for (const url of urls) {
    try {
      const res = await fetch(url);
      const text = await res.text();
      if (!res.ok) continue;
      if (text.trim().startsWith("<")) continue;

      const data = JSON.parse(text);
      const f = data?.features?.[0];
      const [lng, lat] = f?.geometry?.coordinates ?? [];
      if (typeof lng === "number" && typeof lat === "number") {
        if (lebanonDistrictGeoms.length && !isInsideLebanon(lng, lat)) return null;
        return { lng, lat };
      }
    } catch {
      // ignore
    }
  }
  return null;
}

function closeAllSuggest() {
  startFocused.value = false;
  endFocused.value = false;
  startSuggestions.value = [];
  endSuggestions.value = [];
}

function onBlurStart() {
  setTimeout(() => {
    startFocused.value = false;
    startSuggestions.value = [];
  }, 120);
}

function onBlurEnd() {
  setTimeout(() => {
    endFocused.value = false;
    endSuggestions.value = [];
  }, 120);
}

function selectStart(s: Suggestion) {
  startPointText.value = s.label;
  startCoords.value = { lng: s.lng, lat: s.lat };
  startSuggestions.value = [];
  startActiveIdx.value = 0;

  setStartMarker(s.lng, s.lat);
  map?.flyTo({ center: [s.lng, s.lat], zoom: 13, essential: true });
}

function selectEnd(s: Suggestion) {
  endPointText.value = s.label;
  endCoords.value = { lng: s.lng, lat: s.lat };
  endSuggestions.value = [];
  endActiveIdx.value = 0;

  setEndMarker(s.lng, s.lat);
  map?.flyTo({ center: [s.lng, s.lat], zoom: 13, essential: true });
}

function startMove(delta: number) {
  if (!startSuggestions.value.length) return;
  const n = startSuggestions.value.length;
  let i = startActiveIdx.value + delta;
  if (i < 0) i = n - 1;
  if (i >= n) i = 0;
  startActiveIdx.value = i;
}

function endMove(delta: number) {
  if (!endSuggestions.value.length) return;
  const n = endSuggestions.value.length;
  let i = endActiveIdx.value + delta;
  if (i < 0) i = n - 1;
  if (i >= n) i = 0;
  endActiveIdx.value = i;
}

function startEnter() {
  const arr = startSuggestions.value;
  const picked = arr[startActiveIdx.value];

  if (picked) {
    selectStart(picked);
    return;
  }

  const first = arr[0];
  if (!first) return; // TS-safe even with noUncheckedIndexedAccess
  selectStart(first);
}

function endEnter() {
  const arr = endSuggestions.value;
  const picked = arr[endActiveIdx.value];

  if (picked) {
    selectEnd(picked);
    return;
  }

  const first = arr[0];
  if (!first) return;
  selectEnd(first);
}



watch(startPointText, (val) => {
  if (suppressStartEndWatch) return;

  const ll = parseLatLon(val);
  if (ll) {
    if (lebanonDistrictGeoms.length && !isInsideLebanon(ll.lng, ll.lat)) {
      startCoords.value = null;
      startMarker?.remove();
      return;
    }
    startCoords.value = ll;
    setStartMarker(ll.lng, ll.lat);
  } else {
    startCoords.value = null;
  }

  clearTimeout(startTimer);
  startTimer = setTimeout(async () => {
    if (!startFocused.value) return;
    if (parseLatLon(startPointText.value)) {
      startSuggestions.value = [];
      return;
    }
    startSuggestions.value = await photonSuggest(startPointText.value);
    startActiveIdx.value = 0;
  }, 250);
});

watch(endPointText, (val) => {
  if (suppressStartEndWatch) return;

  const ll = parseLatLon(val);
  if (ll) {
    if (lebanonDistrictGeoms.length && !isInsideLebanon(ll.lng, ll.lat)) {
      endCoords.value = null;
      endMarker?.remove();
      return;
    }
    endCoords.value = ll;
    setEndMarker(ll.lng, ll.lat);
  } else {
    endCoords.value = null;
  }

  clearTimeout(endTimer);
  endTimer = setTimeout(async () => {
    if (!endFocused.value) return;
    if (parseLatLon(endPointText.value)) {
      endSuggestions.value = [];
      return;
    }
    endSuggestions.value = await photonSuggest(endPointText.value);
    endActiveIdx.value = 0;
  }, 250);
});

// -------------------- CATEGORY CHIPS (FILTERABLE BY DISTRICT) --------------------
function ensureChipLayers() {
  if (!map) return;

  if (!map.getSource(CHIP_SRC)) {
    map.addSource(CHIP_SRC, { type: "geojson", data: { type: "FeatureCollection", features: [] } });

    map.addLayer({
      id: CHIP_LAYER,
      type: "circle",
      source: CHIP_SRC,
      paint: {
        "circle-radius": 6,
        "circle-color": "#2563eb",
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 2,
        "circle-opacity": 0.95,
      },
    });

    map.addLayer({
      id: CHIP_LABELS,
      type: "symbol",
      source: CHIP_SRC,
      layout: {
        "text-field": ["get", "title"],
        "text-size": 12,
        "text-offset": [0, 1.1],
        "text-anchor": "top",
        "text-optional": true,
      },
      paint: { "text-color": "#111827", "text-halo-color": "#ffffff", "text-halo-width": 1.2 },
    });

    map.on("click", CHIP_LAYER, (e) => {
      const f = e.features?.[0] as any;
      if (!f) return;
      const coords = f.geometry?.coordinates as [number, number];
      const title = String(f.properties?.title ?? "Place");
      const subtitle = String(f.properties?.subtitle ?? "");
      if (coords) showPopup(coords[0], coords[1], title, subtitle);
    });

    map.on("mouseenter", CHIP_LAYER, () => (map!.getCanvas().style.cursor = "pointer"));
    map.on("mouseleave", CHIP_LAYER, () => (map!.getCanvas().style.cursor = ""));
  }
}

function clearCategory() {
  activeCategory.value = null;
  if (!map) return;
  if (map.getSource(CHIP_SRC)) {
    (map.getSource(CHIP_SRC) as any).setData({ type: "FeatureCollection", features: [] });
  }
}

// ✅ Use district bbox if selected, otherwise Lebanon bbox
function getActiveBbox(): [number, number, number, number] {
  if (lastDistrict.value) {
    const b = lastDistrict.value.bbox;
    return [b[0][0], b[0][1], b[1][0], b[1][1]];
  }
  return LBN_BBOX;
}

function categoryToOverpassQuery(cat: string) {
  const [minLon, minLat, maxLon, maxLat] = getActiveBbox();
  const bbox = `(${minLat},${minLon},${maxLat},${maxLon})`;

  if (cat === "restaurants") {
    return `
[out:json][timeout:35];
(
  node["amenity"="restaurant"]${bbox};
  way["amenity"="restaurant"]${bbox};
  relation["amenity"="restaurant"]${bbox};
);
out center 500;
`.trim();
  }

  if (cat === "hotels") {
    return `
[out:json][timeout:35];
(
  node["tourism"="hotel"]${bbox};
  way["tourism"="hotel"]${bbox};
  relation["tourism"="hotel"]${bbox};
);
out center 500;
`.trim();
  }

  if (cat === "museums") {
    return `
[out:json][timeout:35];
(
  node["tourism"="museum"]${bbox};
  way["tourism"="museum"]${bbox};
  relation["tourism"="museum"]${bbox};
);
out center 300;
`.trim();
  }

  if (cat === "hospitals") {
    return `
[out:json][timeout:35];
(
  node["amenity"="hospital"]${bbox};
  way["amenity"="hospital"]${bbox};
  relation["amenity"="hospital"]${bbox};
);
out center 300;
`.trim();
  }

  if (cat === "pharmacies") {
    return `
[out:json][timeout:35];
(
  node["amenity"="pharmacy"]${bbox};
  way["amenity"="pharmacy"]${bbox};
  relation["amenity"="pharmacy"]${bbox};
);
out center 500;
`.trim();
  }

  if (cat === "atms") {
    return `
[out:json][timeout:35];
(
  node["amenity"="atm"]${bbox};
  way["amenity"="atm"]${bbox};
  relation["amenity"="atm"]${bbox};
);
out center 500;
`.trim();
  }

  if (cat === "transit") {
    return `
[out:json][timeout:35];
(
  node["highway"="bus_stop"]${bbox};
  node["railway"="station"]${bbox};
);
out 500;
`.trim();
  }

  return null;
}

function overpassElementsToPoints(data: any): FeatureCollection {
  const feats: Feature<Point>[] = [];
  const els = data?.elements ?? [];

  const districtGeom = lastDistrict.value?.geometry ?? null;

  for (const e of els) {
    const tags = e.tags ?? {};
    const title = String(tags.name ?? tags.brand ?? tags.operator ?? "").trim() || "Unnamed";
    const lng = e.lon ?? e.center?.lon;
    const lat = e.lat ?? e.center?.lat;
    if (typeof lng !== "number" || typeof lat !== "number") continue;

    // ✅ always inside Lebanon
    if (lebanonDistrictGeoms.length && !isInsideLebanon(lng, lat)) continue;

    // ✅ if a district is selected, require point inside that district polygon
    if (districtGeom && !pointInPolygon([lng, lat], districtGeom)) continue;

    const kind = tags.amenity || tags.tourism || tags.highway || tags.railway || "poi";

    feats.push({
      type: "Feature",
      id: `${e.type}/${e.id}`,
      geometry: { type: "Point", coordinates: [lng, lat] },
      properties: { title, subtitle: String(kind), osmType: e.type, osmId: e.id },
    });
  }

  return { type: "FeatureCollection", features: feats };
}

async function toggleCategory(cat: string) {
  if (!map) return;

  ensureChipLayers();

  // If clicking same chip => clear
  if (activeCategory.value === cat) {
    clearCategory();
    return;
  }

  activeCategory.value = cat;
  categoryLoading.value = true;

  try {
    const q = categoryToOverpassQuery(cat);
    if (!q) return;

    const data = await overpass(q);
    const fc = overpassElementsToPoints(data);
    (map.getSource(CHIP_SRC) as any).setData(fc);

    // Fit bounds:
    // - if district selected -> fit district bounds (stable)
    // - else if no district -> fit to points if any
    if (lastDistrict.value) {
      const b = lastDistrict.value.bbox;
      map.fitBounds([b[0][0], b[0][1], b[1][0], b[1][1]], { padding: 60, maxZoom: 12 });
    } else {
      const b = bboxFromFeatureCollection(fc);
      if (b) map.fitBounds([b[0][0], b[0][1], b[1][0], b[1][1]], { padding: 60, maxZoom: 12 });
    }

    bringOverlaysToFront();
  } catch (err: any) {
    console.error(err);
    alert(err?.message || "Failed to load category.");
    clearCategory();
  } finally {
    categoryLoading.value = false;
  }
}

// -------------------- ROUTING --------------------
async function showRoute() {
  if (!map) return;

  if (!startCoords.value && startSuggestions.value.length) startEnter();
  if (!endCoords.value && endSuggestions.value.length) endEnter();

  let s = startCoords.value;
  let e = endCoords.value;

  if (!s) {
    const manual = parseLatLon(startPointText.value);
    s = manual ?? (await photonGeocodeOne(startPointText.value));
    if (s) {
      startCoords.value = s;
      setStartMarker(s.lng, s.lat);
    }
  }

  if (!e) {
    const manual = parseLatLon(endPointText.value);
    e = manual ?? (await photonGeocodeOne(endPointText.value));
    if (e) {
      endCoords.value = e;
      setEndMarker(e.lng, e.lat);
    }
  }

  if (!s || !e) {
    alert("Could not find coordinates for start or end (Lebanon only).");
    return;
  }

  const base =
    routeProfile.value === "walking"
      ? "https://routing.openstreetmap.de/routed-foot"
      : "https://routing.openstreetmap.de/routed-car";

  const url = `${base}/route/v1/driving/${s.lng},${s.lat};${e.lng},${e.lat}?geometries=geojson&overview=full`;

  try {
    const res = await fetch(url);
    const data = await res.json();

    const r0 = data?.routes?.[0];
    if (!r0?.geometry) throw new Error("No route");

    routeInfo.value = {
      distance_m: r0.distance,
      duration_s: r0.duration,
    };

    const fc: FeatureCollection = {
      type: "FeatureCollection",
      features: [{ type: "Feature", geometry: r0.geometry, properties: {} }],
    };

    if (map.getSource(ROUTE_SRC)) {
      (map.getSource(ROUTE_SRC) as any).setData(fc);
    } else {
      map.addSource(ROUTE_SRC, { type: "geojson", data: fc });

      map.addLayer({
        id: ROUTE_LAYER,
        type: "line",
        source: ROUTE_SRC,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#2563eb",
          "line-width": 4,
          "line-dasharray": routeProfile.value === "walking" ? [1.5, 3] : [1, 0],
        },
      });
    }

    map.setPaintProperty(ROUTE_LAYER, "line-dasharray", routeProfile.value === "walking" ? [1.5, 3] : [1, 0]);

    const bounds = new maplibregl.LngLatBounds();
    r0.geometry.coordinates.forEach((c: any) => bounds.extend([c[0], c[1]]));
    map.fitBounds(bounds, { padding: 60 });

    bringOverlaysToFront();
  } catch (err) {
    console.error(err);
    alert("Routing failed.");
  }
}

// -------------------- MAP INIT --------------------
onMounted(() => {
  map = new maplibregl.Map({
    container: mapEl.value as any,
    style: "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json",
    center: [35.8, 33.9],
    zoom: 9,
  });

  map.addControl(new maplibregl.NavigationControl({ showCompass: true }), "bottom-right");

  map.on("load", async () => {
    ensureChipLayers();
    await loadDistricts();
    bringOverlaysToFront();
  });

  map.on("click", () => closeAllSuggest());
});

onBeforeUnmount(() => {
  try {
    photonAbort?.abort();
    overpassAbort?.abort();
    clearMarkers();
    if (map) map.remove();
  } finally {
    map = null;
  }
});
</script>

<style>
.map-container {
  position: relative;
  width: 100%;
  height: 100vh;
}
.map {
  width: 100%;
  height: 100%;
}

.controls {
  position: absolute;
  left: 12px;
  top: 12px;
  z-index: 2;
  background: rgba(255, 255, 255, 0.92);
  padding: 10px;
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 360px;
  box-shadow: 0 8px 18px rgba(0, 0, 0, 0.08);
}

.sel {
  font-size: 13px;
  color: #111827;
}

/* ✅ District dropdown row */
.district-row {
  display: grid;
  grid-template-columns: auto 1fr auto;
  gap: 8px;
  align-items: center;
}
.district-label {
  font-size: 12px;
  font-weight: 800;
  color: #111827;
}
.district-select {
  width: 100%;
  padding: 8px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  background: white;
  outline: none;
}
button.ghost {
  background: transparent !important;
  color: #111827 !important;
  border: 1px solid #e5e7eb !important;
  padding: 8px 10px;
  border-radius: 8px;
  cursor: pointer;
}

.gsearch {
  position: relative;
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 8px;
  align-items: center;
}
.gbtn {
  white-space: nowrap;
}

.gsuggest {
  position: absolute;
  left: 0;
  right: 0;
  top: calc(100% + 6px);
  background: #fff;
  border: 1px solid #e5e7eb;
  border-radius: 10px;
  max-height: 260px;
  overflow: auto;
  z-index: 9999;
  box-shadow: 0 10px 20px rgba(0, 0, 0, 0.08);
}

.gs-item {
  padding: 10px 10px;
  cursor: pointer;
}
.gs-item:hover {
  background: #f3f4f6;
}
.gs-item.active {
  background: #eef2ff;
}
.gs-title {
  font-weight: 700;
  color: #111827;
  font-size: 13px;
}
.gs-sub {
  font-size: 12px;
  color: #6b7280;
  margin-top: 2px;
}

/* chips */
.chips {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.chip {
  padding: 8px 10px;
  border-radius: 999px;
  border: 1px solid #e5e7eb;
  background: white;
  color: #111827;
  cursor: pointer;
  font-weight: 700;
  font-size: 13px;
}
.chip:hover:not(:disabled) {
  background: #f3f4f6;
}
.chip.active {
  background: #111827;
  color: white;
  border-color: #111827;
}
.chip.ghost {
  background: transparent;
}

.controls input {
  width: 100%;
  padding: 8px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  outline: none;
}

.controls button:not(.ghost) {
  padding: 8px 10px;
  border: 0;
  border-radius: 8px;
  background: #111827;
  color: white;
  cursor: pointer;
}

.controls button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.controls .directions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  align-items: start;
}
.controls .directions button {
  grid-column: 1 / -1;
}

.route-tools {
  grid-column: 1 / -1;
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
}
.route-tools .seg {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  font-weight: 700;
  color: #111827;
}

.input-wrap {
  position: relative;
  width: 100%;
}
.suggestions {
  position: absolute;
  left: 0;
  right: 0;
  top: calc(100% + 6px);
  background: #fff;
  border: 1px solid #e5e7eb;
  border-radius: 10px;
  max-height: 220px;
  overflow: auto;
  z-index: 9999;
  box-shadow: 0 10px 20px rgba(0, 0, 0, 0.08);
}
.suggestion-item {
  padding: 8px 10px;
  cursor: pointer;
}
.suggestion-item:hover {
  background: #f3f4f6;
}
.suggestion-item.active {
  background: #eef2ff;
}
.s-title {
  font-weight: 600;
  color: #111827;
}
.s-sub {
  font-size: 12px;
  color: #6b7280;
  margin-top: 2px;
}

.controls .hint {
  font-size: 12px;
  color: #374151;
}

@media (max-width: 640px) {
  .controls {
    left: 10px;
    right: 10px;
    min-width: unset;
    width: calc(100% - 20px);
  }
  .controls .directions {
    grid-template-columns: 1fr;
  }
  .gsearch {
    grid-template-columns: 1fr;
  }
  .gbtn {
    width: 100%;
  }
  .district-row {
    grid-template-columns: 1fr;
  }
}
</style>
