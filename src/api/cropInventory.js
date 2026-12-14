import { area, rewind } from '@turf/turf';
import { summariseCrops } from '../analysis/cropShare.js';
import { apiFetch } from './http.js';
import {
  CROP_INVENTORY_SERVICES,
  CROP_INVENTORY_RASTER_FUNCTION,
  CROP_CLASSES,
} from '../config.js';

/** Print the crop class list so it can be checked. */
export function logCropClasses() {
  console.log('Crop classes counted as cropland (code → name):');
  console.table(
    Object.entries(CROP_CLASSES).map(([code, name]) => ({ code: Number(code), name }))
  );
}

// GET for small requests; POST (form-encoded) when sending polygons, which make URLs too long
async function getJson(url, params, { post = false } = {}) {
  const body = new URLSearchParams(params);
  const response = post
    ? await apiFetch(url, { method: 'POST', body })
    : await apiFetch(`${url}?${body}`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  if (data.error) throw new Error(data.error.message || 'Service error');
  return data;
}

/**
 * GeoJSON (FeatureCollection, Feature, Polygon or MultiPolygon) → ArcGIS polygon JSON.
 * ArcGIS wants outer rings clockwise and holes counter-clockwise (the reverse of GeoJSON).
 */
export function toEsriPolygon(geojson) {
  const rewound = rewind(geojson, { reverse: true });
  const rings = [];
  const collect = (geometry) => {
    if (!geometry) return;
    if (geometry.type === 'Polygon') rings.push(...geometry.coordinates);
    else if (geometry.type === 'MultiPolygon') geometry.coordinates.forEach((p) => rings.push(...p));
  };
  if (rewound.type === 'FeatureCollection') rewound.features.forEach((f) => collect(f.geometry));
  else if (rewound.type === 'Feature') collect(rewound.geometry);
  else collect(rewound);
  return { rings, spatialReference: { wkid: 4326 } };
}

/** Pixel counts per class code inside a polygon. */
async function computeHistogram(url, geojson) {
  const data = await getJson(`${url}/computeHistograms`, {
    geometry: JSON.stringify(toEsriPolygon(geojson)),
    geometryType: 'esriGeometryPolygon',
    renderingRule: JSON.stringify({ rasterFunction: CROP_INVENTORY_RASTER_FUNCTION }),
    f: 'json',
  }, { post: true });
  console.log('computeHistograms raw response:', data);

  const histogram = data.histograms?.[0];
  if (!histogram) return {}; // polygon outside the raster
  // Guard: CROP_CLASSES uses the remapped 0–74 codes. Raw pixel codes mean other things
  // (raw 20 = water, 34 = urban, up to 230), so refuse anything outside the remapped scheme.
  // The service ends the histogram at the highest class present, so the bin count varies.
  if (histogram.min !== -0.5 || histogram.max > 74.5 || histogram.size !== histogram.max + 0.5) {
    throw new Error(
      `unexpected class scheme (min ${histogram.min}, max ${histogram.max}, ${histogram.size} bins)`
    );
  }
  // Bins are one per integer class: bin i ↔ class (min + 0.5 + i)
  const firstCode = Math.round(histogram.min + 0.5);
  const counts = {};
  histogram.counts.forEach((n, i) => {
    if (n > 0) counts[firstCode + i] = n;
  });
  return counts;
}

async function analyseWithService(service, lotGeojson, floodedGeojson) {
  // 1. Whole lot
  const lotCounts = await computeHistogram(service.url, lotGeojson);
  // 2. Flooded part (skipped when nothing is flooded)
  const floodCounts = floodedGeojson ? await computeHistogram(service.url, floodedGeojson) : null;

  return {
    year: service.year,
    ...summariseCrops({
      lotHa: area(lotGeojson) / 10000,
      lotCounts,
      floodedHa: floodedGeojson ? area(floodedGeojson) / 10000 : 0,
      floodCounts,
    }),
  };
}

/**
 * Crop analysis for a lot, trying each year in CROP_INVENTORY_SERVICES in turn.
 * Returns { year, cultivatedHa, cropShareOfLot, exposedHa, cropShareOfFlooded,
 *           pastureHa, topCrops: [{ code, name, ha }] (pasture excluded), lotPixels }.
 */
export async function analyseCropland(lotGeojson, floodedGeojson = null) {
  const failures = [];
  for (const service of CROP_INVENTORY_SERVICES) {
    try {
      return await analyseWithService(service, lotGeojson, floodedGeojson);
    } catch (err) {
      console.warn(`Crop inventory ${service.year} failed:`, err);
      failures.push(`${service.year}: ${err.message}`);
    }
  }
  throw new Error(`All crop inventory years failed (${failures.join('; ')})`);
}
