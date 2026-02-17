<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from "vue";
import maplibregl, { Map } from "maplibre-gl";
import type { FeatureCollection, Point } from "geojson";
import type { Category, PoiProps } from "../data/lebanon-pois";

const props = defineProps<{
  data: FeatureCollection<Point, PoiProps>;
  activeCategories: Category[];
  searchQuery: string;
}>();

const mapEl = ref<HTMLDivElement | null>(null);
let map: Map | null = null;

const SOURCE_ID = "pois";
const LAYER_ID = "pois-layer";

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

onMounted(() => {
  if (!mapEl.value) return;

  map = new maplibregl.Map({
    container: mapEl.value,
    style: "https://demotiles.maplibre.org/style.json",
    center: [35.8623, 33.8547],
    zoom: 8,
  });

  map.addControl(new maplibregl.NavigationControl(), "top-right");

  map.on("load", () => {
    if (!map) return;

    map.addSource(SOURCE_ID, {
      type: "geojson",
      data: filteredGeoJson(),
    });

    map.addLayer({
      id: LAYER_ID,
      type: "circle",
      source: SOURCE_ID,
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

    map.on("click", LAYER_ID, (e) => {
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

    map.on("mouseenter", LAYER_ID, () => {
      if (!map) return;
      map.getCanvas().style.cursor = "pointer";
    });

    map.on("mouseleave", LAYER_ID, () => {
      if (!map) return;
      map.getCanvas().style.cursor = "";
    });

    // Helps when inside grid/layout
    setTimeout(() => map?.resize(), 0);
  });
});

// Update map source when search/filters change
watch(
  () => [props.activeCategories, props.searchQuery],
  () => {
    if (!map) return;
    const src = map.getSource(SOURCE_ID) as any;
    src?.setData?.(filteredGeoJson());
  },
  { deep: true }
);

onBeforeUnmount(() => {
  map?.remove();
  map = null;
});
</script>

<template>
  <div class="box">
    <div ref="mapEl" class="map"></div>
  </div>
</template>

<style scoped>
.box {
  background: white;
  border: 3px solid #111827;
  border-radius: 12px;
  padding: 10px;
  height: calc(100vh - 24px);
  box-sizing: border-box;
}

.map {
  width: 100%;
  height: 100%;
  border-radius: 10px;
  overflow: hidden;
}
</style>
