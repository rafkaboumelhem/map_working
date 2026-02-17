import type { FeatureCollection, Point } from "geojson";

export type Category = "restaurant" | "church" | "hiking" | "cycling";

export type PoiProps = {
  id: string;
  name: string;
  category: Category;
};

export const lebanonPOIs: FeatureCollection<Point, PoiProps> = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      geometry: { type: "Point", coordinates: [35.5018, 33.8938] },
      properties: { id: "r1", name: "Restaurant Beirut Test", category: "restaurant" },
    },
    {
      type: "Feature",
      geometry: { type: "Point", coordinates: [35.5055, 33.8987] },
      properties: { id: "c1", name: "Church Beirut Test", category: "church" },
    },
    {
      type: "Feature",
      geometry: { type: "Point", coordinates: [35.6178, 33.9808] },
      properties: { id: "r2", name: "Jounieh Restaurant Test", category: "restaurant" },
    },
    {
      type: "Feature",
      geometry: { type: "Point", coordinates: [36.0061, 34.25] },
      properties: { id: "h1", name: "Hike: Cedars Trail Test", category: "hiking" },
    },
    {
      type: "Feature",
      geometry: { type: "Point", coordinates: [35.6486, 34.1211] },
      properties: { id: "b1", name: "Cycling: Byblos Coast Test", category: "cycling" },
    },
  ],
};
