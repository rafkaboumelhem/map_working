<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from "vue";
import maplibregl, { Map } from "maplibre-gl";
import type { FeatureCollection, Polygon, MultiPolygon } from "geojson";

type RegionProps = { id: string; name: string };
type RegionsFC = FeatureCollection<Polygon | MultiPolygon, RegionProps>;

const props = defineProps<{
  regions: RegionsFC;
  selectedRegionId: string | null;
}>();

const emit = defineEmits<{
  (e: "select-region", regionId: string | null): void;
}>();

const mapEl = ref<HTMLDivElement | null>(null);
let map: Map | null = null;

const SOURCE_ID = "regions";
const FILL_ID = "regions-fill";
const OUTLINE_ID = "regions-outline";
const SELECT_ID = "regions-selected";

function computeBounds(fc: RegionsFC): [[number, number], [number, number]] | null {
  if (!fc?.features?.length) return null;

  let minLng = Infinity, minLat = Infinity, maxLng = -Infinity, maxLat = -Infinity;

  for (const feat of fc.features) {
    const geom: any = feat.geometry;
    const coords =
      geom.type === "Polygon"
        ? geom.coordinates
        : geom.type === "MultiPolygon"
          ? geom.coordinates.flat()
          : [];

    for (const ring of coords) {
      for (const [lng, lat] of ring) {
        minLng = Math.min(minLng, lng);
        minLat = Math.min(minLat, lat);
        maxLng = Math.max(maxLng, lng);
        maxLat = Math.max(maxLat, lat);
      }
    }
  }
  if (!isFinite(minLng)) return null;
  return [[minLng, minLat], [maxLng, maxLat]];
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

    if (!props.regions?.features?.length) {
      console.error("[LebanonRegionsMap] regions prop is empty / not passed correctly");
      return;
    }

    map.addSource(SOURCE_ID, {
      type: "geojson",
      data: props.regions,
      promoteId: "id",
    });

    // Base fill
    map.addLayer({
      id: FILL_ID,
      type: "fill",
      source: SOURCE_ID,
      paint: {
        "fill-color": "#7c3aed",
        "fill-opacity": 0.18,
      },
    });

    // Outline
    map.addLayer({
      id: OUTLINE_ID,
      type: "line",
      source: SOURCE_ID,
      paint: {
        "line-color": "#111827",
        "line-width": 2,
      },
    });

    // Selected overlay (filter changes)
    map.addLayer({
      id: SELECT_ID,
      type: "fill",
      source: SOURCE_ID,
      filter: ["==", ["get", "id"], props.selectedRegionId ?? ""],
      paint: {
        "fill-color": "#f59e0b",
        "fill-opacity": 0.35,
      },
    });

    map.on("click", FILL_ID, (e) => {
      const f = e.features?.[0] as any;
      const id = f?.properties?.id ?? null;
      emit("select-region", id);
    });

    map.on("mouseenter", FILL_ID, () => map && (map.getCanvas().style.cursor = "pointer"));
    map.on("mouseleave", FILL_ID, () => map && (map.getCanvas().style.cursor = ""));

    // Force visibility: resize + fit bounds
    setTimeout(() => map?.resize(), 0);

    const b = computeBounds(props.regions);
    if (b) map.fitBounds(b, { padding: 30, duration: 0 });
  });
});

watch(
  () => props.selectedRegionId,
  (id) => {
    if (!map) return;
    if (!map.getLayer(SELECT_ID)) return;
    map.setFilter(SELECT_ID, ["==", ["get", "id"], id ?? ""]);
  }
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
