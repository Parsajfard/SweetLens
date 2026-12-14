import { area } from '@turf/turf';
import { CADASTRE_LOTS_LAYER_URL } from '../config.js';
import { apiFetch } from './http.js';

/*
 * NO_LOT formats found in the data (checked against the live layer):
 *   "4 019 828" – 7 digits grouped by spaces (≈4.62M lots)
 *   "PC-03196"  – common-part lots, "PC-" + 5 digits (≈36k lots)
 * Nothing else.
 */

/**
 * Turn user input into the NO_LOT format stored in the layer.
 * Returns null if the input can't be a lot number.
 */
export function normaliseLotNumber(input) {
  const compact = input.toUpperCase().replace(/[\s\-_.]/g, '');

  if (/^\d{7}$/.test(compact)) {
    return `${compact[0]} ${compact.slice(1, 4)} ${compact.slice(4)}`;
  }

  const pc = compact.match(/^PC(\d{1,5})$/);
  if (pc) return `PC-${pc[1].padStart(5, '0')}`;

  return null;
}

async function queryLots(params) {
  const search = new URLSearchParams({
    outFields: '*',
    outSR: '4326',
    returnGeometry: 'true',
    f: 'geojson',
    ...params,
  });

  const response = await apiFetch(`${CADASTRE_LOTS_LAYER_URL}/query?${search}`);
  if (!response.ok) {
    throw new Error(`Cadastre request failed (HTTP ${response.status})`);
  }

  const data = await response.json();
  console.log('Cadastre raw response:', data);

  // ArcGIS reports errors inside a 200 response
  if (data.error) {
    throw new Error(data.error.message || 'Cadastre service returned an error');
  }
  return data.features || [];
}

/**
 * Build the lot object kept in React state:
 *   { number, geojson: FeatureCollection, areaHa }
 * All features passed in must share the same NO_LOT.
 */
function toLot(features) {
  const geojson = { type: 'FeatureCollection', features };
  return {
    number: features[0].properties.NO_LOT,
    geojson,
    areaHa: area(geojson) / 10000,
  };
}

/** The lot containing a WGS84 point, or null if there is none. */
export async function fetchLotAtPoint(lat, lng) {
  const features = await queryLots({
    geometry: `${lng},${lat}`,
    geometryType: 'esriGeometryPoint',
    inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
  });
  if (features.length === 0) return null;

  // If several lots overlap the point, keep the first lot (and all its parts).
  const number = features[0].properties.NO_LOT;
  return toLot(features.filter((f) => f.properties.NO_LOT === number));
}

/** The lot with this number (already normalised), or null if there is none. */
export async function fetchLotByNumber(lotNumber) {
  const escaped = lotNumber.replace(/'/g, "''");
  const features = await queryLots({ where: `NO_LOT = '${escaped}'` });
  if (features.length === 0) return null;
  return toLot(features);
}
