<script setup lang="ts">
console.log("✅ LebanonMap.vue is running");
alert("LebanonMap.vue loaded");

import { nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import maplibregl, { Map } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

import type { FeatureCollection, Point } from "geojson";
import type { Category, PoiProps } from "../data/lebanon-pois";

const props = defineProps<{
  data: FeatureCollection<Point, PoiProps>;
  activeCategories: Category[];
  searchQuery: string;
}>();

const mapEl = ref<HTMLDivElement | null>(null);
let map: Map | null = null;

const POI_SOURCE_ID = "pois";
const POI_LAYER_ID = "pois-layer";

const MASK_SOURCE_ID = "lbn-mask-source";
const MASK_LAYER_ID = "lbn-mask-layer";

// ✅ Use the file you *definitely* have (from your screenshot)
const LEBANON_GEOJSON_URL = "/geo/export.geojson";

type LngLat = [number, number];
type Ring = LngLat[];

function filteredGeoJson(): FeatureCollection<Point, PoiProps> {
  const q = props.searchQuery.trim().toLowerCase();
  const cats = new Set(props.activeCategories);

  return {
    type: "FeatureCollection",
    features: props.data.features.filter((f) => {
      const name = (f.properties?.name ?? "").toLowerCase();
      const category = f.properties?.category;
      const matchCategory = category ? cats.has(category) : false;
      const matchSearch = q ? name.includes(q) : true;
      return matchCategory && matchSearch;
    }),
  };
}

function flyToFeatureByName(name: string) {
  if (!map) return;
  const f = props.data.features.find(
    (x) => (x.properties?.name ?? "").toLowerCase() === name.toLowerCase()
  );
  if (!f) return;

  const coords = f.geometry.coordinates as [number, number];
  map.flyTo({ center: coords, zoom: 13, speed: 1.2 });
}

// ✅ Solution 3: pull outer rings from ALL polygons in the FeatureCollection
function extractAllOuterRings(geo: any): Ring[] {
  const features = geo?.type === "FeatureCollection" ? geo.features : [geo];
  const rings: Ring[] = [];

  const toRing = (coords: any[]): Ring =>
    (coords ?? [])
      .map((p) => (Array.isArray(p) && p.length >= 2 ? ([p[0], p[1]] as LngLat) : null))
      .filter((x): x is LngLat => x !== null);

  for (const feat of features) {
    const geom = feat?.geometry ?? feat;
    if (!geom) continue;

    if (geom.type === "Polygon") {
      rings.push(toRing(geom.coordinates?.[0]));
    } else if (geom.type === "MultiPolygon") {
      for (const poly of geom.coordinates ?? []) {
        rings.push(toRing(poly?.[0]));
      }
    }
  }

  if (!rings.length) throw new Error("No polygon rings found in boundary GeoJSON.");
  return rings;
}

function computeBoundsFromRings(rings: Ring[]): [[number, number], [number, number]] {
  let minLng = 180,
    minLat = 90,
    maxLng = -180,
    maxLat = -90;

  for (const ring of rings) {
    for (const [lng, lat] of ring) {
      if (lng < minLng) minLng = lng;
      if (lat < minLat) minLat = lat;
      if (lng > maxLng) maxLng = lng;
      if (lat > maxLat) maxLat = lat;
    }
  }

  return [
    [minLng, minLat],
    [maxLng, maxLat],
  ];
}

function buildMaskGeoJson(lebanonRings: Ring[]) {
  const worldRing: Ring = [
    [-180, -90],
    [180, -90],
    [180, 90],
    [-180, 90],
    [-180, -90],
  ];

  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: {},
        geometry: {
          type: "MultiPolygon",
          coordinates: [[worldRing, ...lebanonRings]],
        },
      },
    ],
  };
}

onMounted(() => {
  if (!mapEl.value) return;

  map = new maplibregl.Map({
    container: mapEl.value,
    style: "https://demotiles.maplibre.org/style.json",
    center: [35.8623, 33.8547],
    zoom: 8,
  });

  map.addControl(new maplibregl.NavigationControl(), "top-right");

  map.on("load", async () => {
    if (!map) return;

    // 1) Load boundary (known path)
    let boundaryGeo: any;
    try {
      const resp = await fetch(LEBANON_GEOJSON_URL);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      boundaryGeo = await resp.json();
    } catch (e: any) {
      alert(`Boundary file failed to load: ${LEBANON_GEOJSON_URL}\n${String(e)}`);
      return;
    }

    // 2) Build mask
    let lebanonRings: Ring[];
    try {
      lebanonRings = extractAllOuterRings(boundaryGeo);
    } catch (e: any) {
      alert(`Boundary loaded but has no polygons.\n${String(e)}`);
      return;
    }

    const bounds = computeBoundsFromRings(lebanonRings);
    const maskGeo = buildMaskGeoJson(lebanonRings);

    // 3) Add POIs (top layer)
    if (!map.getSource(POI_SOURCE_ID)) {
      map.addSource(POI_SOURCE_ID, { type: "geojson", data: filteredGeoJson() });
    }
    if (!map.getLayer(POI_LAYER_ID)) {
      map.addLayer({
        id: POI_LAYER_ID,
        type: "circle",
        source: POI_SOURCE_ID,
        paint: {
          "circle-radius": 7,
          "circle-stroke-width": 1.5,
          "circle-stroke-color": "#ffffff",
          "circle-color": [
            "match",
            ["get", "category"],
            "restaurant",
            "#e74c3c",
            "church",
            "#3498db",
            "hiking",
            "#2ecc71",
            "cycling",
            "#f1c40f",
            "#9b59b6",
          ],
        },
      });
    }

    // 4) Add mask BELOW POIs but ABOVE basemap
    if (!map.getSource(MASK_SOURCE_ID)) {
      map.addSource(MASK_SOURCE_ID, { type: "geojson", data: maskGeo as any });
    } else {
      const src = map.getSource(MASK_SOURCE_ID) as any;
      if (src?.setData) src.setData(maskGeo);
    }

    if (!map.getLayer(MASK_LAYER_ID)) {
      map.addLayer(
        {
          id: MASK_LAYER_ID,
          type: "fill",
          source: MASK_SOURCE_ID,
          paint: {
            // DEBUG: should darken everything OUTSIDE Lebanon immediately
            "fill-color": "#000000",
            "fill-opacity": 0.4,
          },
        },
        POI_LAYER_ID
      );
    }

    // Force layer order (super important)
    try {
      map.moveLayer(MASK_LAYER_ID);
      map.moveLayer(POI_LAYER_ID);
      // Now put mask back under POIs:
      map.moveLayer(MASK_LAYER_ID, POI_LAYER_ID);
    } catch {}

    // 5) Lock + fit
    map.setMaxBounds(bounds);
    map.fitBounds(bounds, { padding: 20, duration: 0 });

    // 6) POI interactions
    map.on("click", POI_LAYER_ID, (e) => {
      if (!map) return;
      const feature = e.features?.[0] as any;
      if (!feature) return;

      const coords = feature.geometry.coordinates as [number, number];
      const name = feature.properties?.name ?? "Unknown";
      const category = feature.properties?.category ?? "";

      new maplibregl.Popup()
        .setLngLat(coords)
        .setHTML(`<strong>${name}</strong><br/>${category}`)
        .addTo(map);
    });

    map.on("mouseenter", POI_LAYER_ID, () => map && (map.getCanvas().style.cursor = "pointer"));
    map.on("mouseleave", POI_LAYER_ID, () => map && (map.getCanvas().style.cursor = ""));

    await nextTick();
    setTimeout(() => map?.resize(), 0);
  });
});

watch(
  () => [props.activeCategories, props.searchQuery],
  () => {
    if (!map) return;
    const src = map.getSource(POI_SOURCE_ID) as any;
    if (src?.setData) src.setData(filteredGeoJson());
  },
  { deep: true }
);

onBeforeUnmount(() => {
  map?.remove();
  map = null;
});

defineExpose({ flyToFeatureByName });
</script>

<template>
  <div class="map-wrap">
    <div ref="mapEl" class="map"></div>
  </div>
</template>

<style scoped>
.map-wrap {
  width: 100%;
  height: 100%;
  min-height: 100vh;
}
.map {
  width: 100%;
  height: 100%;
  min-height: 100vh;
}
</style>
