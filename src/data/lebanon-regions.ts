import type { FeatureCollection, Polygon } from "geojson";

export type LebanonRegionProps = { id: string; name: string };

export const lebanonRegionsGeoJson: FeatureCollection<Polygon, LebanonRegionProps> = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: { id: "beirut", name: "Beirut" },
      geometry: {
        type: "Polygon",
        coordinates: [[[35.47, 33.87],[35.56, 33.87],[35.56, 33.93],[35.47, 33.93],[35.47, 33.87]]],
      },
    },
    {
      type: "Feature",
      properties: { id: "mount-lebanon", name: "Mount Lebanon" },
      geometry: {
        type: "Polygon",
        coordinates: [[[35.40, 33.70],[35.85, 33.70],[35.85, 34.05],[35.40, 34.05],[35.40, 33.70]]],
      },
    },
    {
      type: "Feature",
      properties: { id: "north", name: "North" },
      geometry: {
        type: "Polygon",
        coordinates: [[[35.45, 34.05],[36.10, 34.05],[36.10, 34.45],[35.45, 34.45],[35.45, 34.05]]],
      },
    },
    {
      type: "Feature",
      properties: { id: "akkar", name: "Akkar" },
      geometry: {
        type: "Polygon",
        coordinates: [[[35.80, 34.45],[36.35, 34.45],[36.35, 34.70],[35.80, 34.70],[35.80, 34.45]]],
      },
    },
    {
      type: "Feature",
      properties: { id: "beqaa", name: "Beqaa" },
      geometry: {
        type: "Polygon",
        coordinates: [[[35.85, 33.55],[36.55, 33.55],[36.55, 34.15],[35.85, 34.15],[35.85, 33.55]]],
      },
    },
    {
      type: "Feature",
      properties: { id: "baalbek-hermel", name: "Baalbek-Hermel" },
      geometry: {
        type: "Polygon",
        coordinates: [[[36.10, 34.15],[36.70, 34.15],[36.70, 34.60],[36.10, 34.60],[36.10, 34.15]]],
      },
    },
    {
      type: "Feature",
      properties: { id: "nabatieh", name: "Nabatieh" },
      geometry: {
        type: "Polygon",
        coordinates: [[[35.45, 33.20],[36.05, 33.20],[36.05, 33.55],[35.45, 33.55],[35.45, 33.20]]],
      },
    },
    {
      type: "Feature",
      properties: { id: "south", name: "South" },
      geometry: {
        type: "Polygon",
        coordinates: [[[35.15, 33.00],[35.70, 33.00],[35.70, 33.30],[35.15, 33.30],[35.15, 33.00]]],
      },
    },
  ],
};
