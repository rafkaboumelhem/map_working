<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import LebanonCombinedMap from "./components/LebanonCombineMap.vue";

import { lebanonPOIs, type Category } from "./data/lebanon-pois";
import { loadLebanonADM2 } from "./data/lebanon-adm2";

// Sidebar state
const search = ref("");
const selectedRegionId = ref<string | null>(null);
const routeMode = ref<"car" | "walk" | "hike">("car");

const categories = ref<Record<Category, boolean>>({
  restaurant: true,
  church: true,
  hiking: true,
  cycling: true,
});

const activeCategories = computed(() =>
  (Object.keys(categories.value) as Category[]).filter((k) => categories.value[k])
);

// Regions (ADM2) load
const regions = ref<any | null>(null);
const regionsError = ref<string | null>(null);
const loading = ref(true);


onMounted(async () => {
  loading.value = true;
  regionsError.value = null;

  try {
    regions.value = await loadLebanonADM2();
  } catch (e: any) {
    regionsError.value = e?.message ?? String(e);
    regions.value = null;
  } finally {
    loading.value = false;
  }
});
</script>
<template>
  <main class="map-area">
    <LebanonCombinedMap
      v-if="regions && !regionsError"
      :regions="regions"
      :pois="lebanonPOIs"
      :active-categories="activeCategories"
      :search-query="search"
      :selected-region-id="selectedRegionId"
      :route-mode="routeMode"
      @select-region="selectedRegionId = $event"
    />

    <div v-else class="empty">
      <div v-if="loading"><strong>Loading map…</strong></div>
      <div v-else><strong>Map not ready</strong></div>
    </div>
  </main>
</template>



<style>
html,
body,
#app {
  height: 100%;
  margin: 0;
  padding: 0;
}
</style>

<style scoped>
.layout {
  display: grid;
  grid-template-columns: 340px 1fr;
  height: 100vh;
}

.panel {
  height: 100vh;
  overflow: auto;
  background: #fff;
  border-right: 1px solid #e5e7eb;
  padding: 16px;
  z-index: 2;
}

.map-area {
  height: 100vh;
  overflow: hidden;
  min-width: 0;
  background: #f3f4f6;
  padding: 0;         /* ✅ important */
  display: flex;
}

.map-area > * {
  flex: 1;
}

.title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.badge {
  font-size: 12px;
  font-weight: 800;
  border: 1px solid #d1d5db;
  border-radius: 999px;
  padding: 6px 10px;
  background: #f9fafb;
}

.badge.bad {
  border-color: #ef4444;
  background: #fef2f2;
}

.meta {
  margin: 8px 0 0;
  font-size: 13px;
  color: #4b5563;
}

.label {
  display: block;
  margin: 12px 0 6px;
  font-weight: 600;
}

.input {
  width: 100%;
  padding: 10px;
  border: 1px solid #d1d5db;
  border-radius: 10px;
  outline: none;
  background: #fff;
}

.filters {
  margin-top: 14px;
  display: grid;
  gap: 10px;
}

.check {
  display: flex;
  gap: 10px;
  align-items: center;
}

.info {
  margin: 12px 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.small {
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid #d1d5db;
  background: #fff;
  cursor: pointer;
}

.hint {
  margin-top: 12px;
  font-size: 13px;
  color: #6b7280;
  line-height: 1.4;
}

.warn {
  border: 1px solid #f59e0b;
  background: #fffbeb;
  border-radius: 12px;
  padding: 12px;
  margin: 10px 0;
  color: #92400e;
}

.empty {
  flex: 1;
  border: 2px dashed #d1d5db;
  border-radius: 12px;
  display: grid;
  place-items: center;
  color: #374151;
}
</style>
