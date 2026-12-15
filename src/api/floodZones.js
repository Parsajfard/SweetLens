import { bbox as turfBbox, bboxClip, booleanIntersects } from '@turf/turf';
import {
  FLOOD_REGULATORY_LAYER_URL,
  FLOOD_LEGACY_LAYER_URL,
  FLOOD_TILES_URL,
  FLOOD_ALEA_CLASSES,
  FLOOD_LIVE_TIMEOUT_MS,
} from '../config.js';
import { toEsriPolygon } from './cropInventory.js';
import { apiFetch } from './http.js';
import { loadTilesFor } from './floodTiles.js';
import { legacyFloodClass, floodClassLabel } from '../analysis/floodClasses.js';

/*
 * Lookup order: live regulatory layer -> live legacy layer -> local copy (province-wide tiles).
 *
 * Each source answers with one outcome:
 *   'found'       – flood polygons intersect the lot
 *   'empty'       – the source answered: no flood polygon here
 *   'unavailable' – the source could not answer (server error, tiles not loadable…)
 *
 * The local copy of the legacy database, so it only stands in for the live
 * legacy layer when that layer is unavailable.
 *
 * Overall result (what a lender reads):
 *   status 'flooded'      – polygons found; `source` says where
 *   status 'no-polygon'   – every source that matters answered "empty": no flood polygon here
 *                           (floodContext.js then says whether other flood mapping exists)
 *   status 'unavailable'  – nothing found, and at least one source could not answer:
 *                           we don't know whether the lot is in a flood zone
 */

// Legacy polygons are grouped by recurrence class ("- Pont" goes with its base class)
const legacyHazard = (p) => floodClassLabel(legacyFloodClass(p.Description));

export const FLOOD_SOURCES = {
  regulatory: {
    label: 'New-generation map',
    hazardOf: (p) => FLOOD_ALEA_CLASSES[p.ALEA] ?? `ALEA ${p.ALEA}`,
  },
  // Live service and local copy are the same database (BDZI); `sourceAccess` tells them apart
  legacy: {
    label: 'Legacy flood map (Données Québec)',
    hazardOf: legacyHazard,
  },
  local: {
    label: 'Legacy flood map (Données Québec)',
    hazardOf: legacyHazard,
  },
};

// From the local tiles' index.json metadata (scripts/extract-flood-zones.mjs): { dataVersion, fileDate }
let localMeta = null;

/**
 * "Legacy flood map (Données Québec), data version V2019-06".
 * The version is the BDZI `Version` field ("version des données"): from the local tiles'
 * metadata, or from the live features themselves. Never a guessed "edition".
 */
function labelFor(id, features = []) {
  if (id === 'regulatory') return FLOOD_SOURCES.regulatory.label;
  const versions =
    id === 'local'
      ? [localMeta?.dataVersion].filter(Boolean)
      : [...new Set(features.map((f) => f.properties?.Version).filter(Boolean))];
  return versions.length === 1 ? `${FLOOD_SOURCES[id].label}, data version ${versions[0]}` : FLOOD_SOURCES[id].label;
}

/** How the answer was read: for the tooltip and the report (file date only for the local copy) */
const sourceFacts = (id) =>
  id === 'local'
    ? { sourceAccess: 'local copy', sourceFileDate: localMeta?.fileDate ?? null }
    : id === 'none'
      ? { sourceAccess: null, sourceFileDate: null }
      : { sourceAccess: 'live service', sourceFileDate: null };

/** Flood polygons (GeoJSON features) intersecting the lot. Sent as POST: polygons are long. */
async function queryLiveLayer(layerUrl, lotGeojson) {
  const body = new URLSearchParams({
    geometry: JSON.stringify(toEsriPolygon(lotGeojson)),
    geometryType: 'esriGeometryPolygon',
    inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    outFields: '*',
    outSR: '4326',
    returnGeometry: 'true',
    f: 'geojson',
  });

  let response;
  try {
    response = await apiFetch(`${layerUrl}/query`, {
      method: 'POST',
      body,
      signal: AbortSignal.timeout(FLOOD_LIVE_TIMEOUT_MS),
    });
  } catch (err) {
    if (err.name === 'TimeoutError') {
      throw new Error(`no answer within ${FLOOD_LIVE_TIMEOUT_MS / 1000} s`);
    }
    throw new Error(`network error (${err.message})`);
  }
  if (!response.ok) throw new Error(`HTTP ${response.status}`);

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error('the server returned a non-JSON page (service down)');
  }
  console.log(`Flood layer raw response (${layerUrl}):`, data);

  if (data.error) throw new Error(data.error.message || 'service error');
  if (data.exceededTransferLimit || data.properties?.exceededTransferLimit) {
    console.warn('Flood query hit the record limit; some polygons may be missing.');
  }
  return data.features || [];
}

/**
 * Local copy: only the tiles that meet the lot's bounding box are fetched (then cached).
 * Polygons crossing tile edges are stored as pieces with the same OBJECTID; a piece is
 * identified by OBJECTID + tile, and the analysis unions the pieces, so areas are exact.
 */
async function queryLocalTiles(lotGeojson) {
  const lotBbox = turfBbox(lotGeojson);
  const { features, index, tiles } = await loadTilesFor(FLOOD_TILES_URL, lotBbox, (f, tile) =>
    f.properties?.OBJECTID != null ? `${f.properties.OBJECTID}@${tile}` : null
  );
  const versions = index.metadata?.versions ?? [];
  localMeta = {
    dataVersion: index.metadata?.dataVersion ?? (versions.length === 1 ? versions[0] : null),
    fileDate: index.metadata?.fileDate ?? null,
  };
  // Large river polygons have many thousand vertices: keep only their part near the lot
  // (a box LOCAL_CLIP_MARGIN_DEG around it), which is exact inside the lot and much faster
  const near = grownBbox(lotBbox, LOCAL_CLIP_MARGIN_DEG);
  const matches = [];
  for (const feature of features) {
    try {
      if (!bboxesOverlap(lotBbox, turfBbox(feature))) continue;
      const local = clipNear(feature, near);
      if (local && lotGeojson.features.some((lotPart) => booleanIntersects(lotPart, local))) matches.push(local);
    } catch (err) {
      console.warn('Skipping a local flood polygon with invalid geometry:', err);
    }
  }
  console.log(`Local flood tiles ${tiles.join(', ') || '(none)'}: ${matches.length} polygon piece(s) intersect the lot`);
  return matches;
}

const LOCAL_CLIP_MARGIN_DEG = 0.003; // ~300 m
const grownBbox = (b, d) => [b[0] - d, b[1] - d, b[2] + d, b[3] + d];
function clipNear(feature, box) {
  const b = turfBbox(feature);
  if (b[0] >= box[0] && b[1] >= box[1] && b[2] <= box[2] && b[3] <= box[3]) return feature; // already small
  const g = bboxClip(feature, box).geometry;
  g.coordinates =
    g.type === 'Polygon'
      ? g.coordinates.filter((r) => r.length >= 4)
      : g.coordinates.map((p) => p.filter((r) => r.length >= 4)).filter((p) => p.length);
  return g.coordinates.length ? { type: 'Feature', properties: feature.properties, geometry: g } : null;
}

const bboxesOverlap = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

async function tryOutcome(id, run) {
  try {
    const features = await run();
    return { id, label: labelFor(id, features), outcome: features.length ? 'found' : 'empty', features };
  } catch (err) {
    console.warn(`Flood source "${id}" unavailable:`, err);
    return { id, label: labelFor(id), outcome: 'unavailable', error: err.message, features: [] };
  }
}

const strip = ({ features, ...rest }) => rest; // outcomes without geometry, for the UI

/**
 * Returns {
 *   status: 'flooded' | 'no-polygon' | 'unavailable',
 *   source: 'regulatory' | 'legacy' | 'local' | 'none',
 *   sourceLabel, sourceAccess: 'live service' | 'local copy' | null, sourceFileDate (local copy only),
 *   features, hazardOf,
 *   outcomes: [{ id, label, outcome, error? }]   – every source that was consulted
 * }
 */
export async function fetchFloodZones(lotGeojson) {
  const outcomes = [];
  const found = (o) => ({
    status: 'flooded',
    source: o.id,
    sourceLabel: o.label,
    ...sourceFacts(o.id),
    features: o.features,
    hazardOf: FLOOD_SOURCES[o.id].hazardOf,
    outcomes: outcomes.map(strip),
  });

  const regulatory = await tryOutcome('regulatory', () =>
    queryLiveLayer(FLOOD_REGULATORY_LAYER_URL, lotGeojson)
  );
  outcomes.push(regulatory);
  if (regulatory.outcome === 'found') return found(regulatory);

  const legacy = await tryOutcome('legacy', () =>
    queryLiveLayer(FLOOD_LEGACY_LAYER_URL, lotGeojson)
  );
  outcomes.push(legacy);
  if (legacy.outcome === 'found') return found(legacy);

  // The local copy only stands in for the live legacy layer when it is unavailable
  let legacyAnswer = legacy;
  if (legacy.outcome === 'unavailable') {
    legacyAnswer = await tryOutcome('local', () => queryLocalTiles(lotGeojson));
    outcomes.push(legacyAnswer);
    if (legacyAnswer.outcome === 'found') return found(legacyAnswer);
  }

  const everyoneAnswered =
    regulatory.outcome === 'empty' && legacyAnswer.outcome === 'empty';
  return {
    status: everyoneAnswered ? 'no-polygon' : 'unavailable',
    source: everyoneAnswered ? legacyAnswer.id : 'none',
    sourceLabel: everyoneAnswered ? legacyAnswer.label : null,
    ...sourceFacts(everyoneAnswered ? legacyAnswer.id : 'none'),
    features: [],
    hazardOf: () => null,
    outcomes: outcomes.map(strip),
  };
}
