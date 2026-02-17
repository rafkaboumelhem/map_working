import type { FeatureCollection, Polygon, MultiPolygon } from "geojson";

export type Adm2Props = {
  shapeName: string;
  shapeISO?: string;
  shapeID?: string;
  [k: string]: any;
};

export async function loadLebanonADM2(): Promise<
  FeatureCollection<Polygon | MultiPolygon, Adm2Props>
> {
  const res = await fetch("/geo/geoBoundaries-LBN-ADM2_simplified.geojson");

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} loading GeoJSON`);
  }

  return await res.json();
}
