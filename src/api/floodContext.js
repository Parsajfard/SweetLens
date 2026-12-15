import {
  bbox as turfBbox,
  booleanIntersects,
  booleanPointInPolygon,
  buffer,
  featureCollection,
  intersect,
  area,
} from '@turf/turf';
import { FLOOD_CONTEXT_TILES_URL, FLOOD_LINE_NEAR_M, FLOOD_ELEVATION_NEAR_M } from '../config.js';
import { loadTilesFor } from './floodTiles.js';

/*
 * For a lot, look in the other BDZI layers (local, province-wide tiles; only the tiles around
 * the lot are fetched):
 *   - map sheets (Carto_ZI_S) covering the lot, with their official PDF
 *   - high-water lines (ZOI_l) within FLOOD_LINE_NEAR_M
 *   - flood-elevation points (CO_CRUE_p) within FLOOD_ELEVATION_NEAR_M
 *
 * A sheet whose report also has digitized polygons in ZOI_s is "digitized": if such a sheet
 * covers the lot and there is no polygon, the lot was mapped and is outside the flood zone.
 */

/**
 * Status-layer features around `bbox`. Map sheets are copied whole into every tile they touch
 * and high-water lines are cut at tile edges: both are identified by layer + OBJECTID, so a
 * sheet or line is counted once whichever tiles it comes from.
 */
async function loadContext(bbox) {
  let loaded;
  try {
    loaded = await loadTilesFor(FLOOD_CONTEXT_TILES_URL, bbox, (f) =>
      f.properties?.layer === 'sheet' ? `sheet ${f.properties.OBJECTID}` : null
    );
  } catch (err) {
    throw new Error(`could not load flood context tiles (${err.message})`);
  }
  const { features, index } = loaded;
  return {
    sheets: features.filter((f) => f.properties.layer === 'sheet').map(withBbox),
    lines: features.filter((f) => f.properties.layer === 'line').map(withBbox),
    points: features.filter((f) => f.properties.layer === 'elevation'),
    digitized: new Set(index.metadata?.digitizedReports ?? []),
  };
}
const withBbox = (f) => ({ f, bbox: turfBbox(f) });
const overlaps = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
// Degrees per metre, generous enough for southern Québec latitudes
const grow = (b, m) => {
  const d = m / 70000;
  return [b[0] - d, b[1] - d, b[2] + d, b[3] + d];
};

const safe = (fn, fallback) => {
  try {
    return fn();
  } catch (err) {
    console.warn('Flood context geometry error, skipped:', err);
    return fallback;
  }
};

/**
 * Returns {
 *   sheets: [{ number, name, report, scale, url, digitized, coverPct }]  (largest cover first),
 *   linesNearby, elevationsNearby
 * }
 */
export async function fetchFloodContext(lotGeojson) {
  const lotBbox = turfBbox(lotGeojson);
  // Fetch tiles out to the furthest search distance (elevation points)
  const ctx = await loadContext(grow(lotBbox, Math.max(FLOOD_LINE_NEAR_M, FLOOD_ELEVATION_NEAR_M)));
  const lotParts = lotGeojson.features;
  const lotHa = area(lotGeojson) / 10000;

  const sheets = [];
  for (const { f, bbox } of ctx.sheets) {
    if (!overlaps(bbox, lotBbox)) continue;
    const coveredHa = lotParts.reduce(
      (sum, part) => sum + safe(() => {
        const x = intersect(featureCollection([part, f]));
        return x ? area(x) / 10000 : 0;
      }, 0),
      0
    );
    if (coveredHa <= 0) continue;
    const p = f.properties;
    sheets.push({
      number: p.No_Carte,
      name: p.Nom_Carte,
      report: p.NO_RAPPORT,
      scale: p.ECHELLE,
      url: p.url,
      digitized: ctx.digitized.has(String(p.NO_RAPPORT || '').trim()),
      coverPct: lotHa > 0 ? (coveredHa / lotHa) * 100 : 0,
    });
  }
  sheets.sort((a, b) => b.coverPct - a.coverPct);

  const lineZone = safe(() => buffer(lotGeojson, FLOOD_LINE_NEAR_M, { units: 'meters' }), null);
  const lineBox = grow(lotBbox, FLOOD_LINE_NEAR_M);
  // A line cut at tile edges comes in pieces: count distinct lines (OBJECTID)
  const linesNearby = lineZone
    ? new Set(
        ctx.lines
          .filter(({ f, bbox }) =>
            overlaps(bbox, lineBox) &&
            safe(() => lineZone.features.some((z) => booleanIntersects(z, f)), false)
          )
          .map(({ f }, i) => f.properties.OBJECTID ?? `piece ${i}`)
      ).size
    : 0;

  const pointZone = safe(() => buffer(lotGeojson, FLOOD_ELEVATION_NEAR_M, { units: 'meters' }), null);
  const pointBox = grow(lotBbox, FLOOD_ELEVATION_NEAR_M);
  const elevationsNearby = pointZone
    ? ctx.points.filter((f) => {
        const [x, y] = f.geometry.coordinates;
        return (
          x >= pointBox[0] && x <= pointBox[2] && y >= pointBox[1] && y <= pointBox[3] &&
          safe(() => pointZone.features.some((z) => booleanPointInPolygon(f, z)), false)
        );
      }).length
    : 0;

  return { sheets, linesNearby, elevationsNearby };
}

export const FLOOD_MAPPING_LABELS = {
  'in-zone': 'In mapped flood zone',
  'pdf-only': 'Flood map sheet exists (PDF only)',
  'outside-zone': 'Outside mapped flood zone',
  'line-only': 'High-water line only',
  'elevations-only': 'Flood elevations only',
  none: 'No flood mapping found',
  unknown: 'Unknown – flood data unavailable',
};

/**
 * Most specific mapping status for a lot.
 *   polygonStatus: 'flooded' | 'no-polygon' | 'unavailable' (from fetchFloodZones)
 *   context: result of fetchFloodContext, or null if it could not be loaded
 * Order when there is no polygon: PDF-only sheet > digitized sheet (outside zone)
 *   > high-water line > flood elevations > nothing.
 * A PDF-only sheet comes first: it may show a flood zone that was never digitized.
 */
export function floodMappingStatus(polygonStatus, context) {
  if (polygonStatus === 'flooded') return 'in-zone';
  if (polygonStatus !== 'no-polygon' || !context) return 'unknown';
  if (context.sheets.some((s) => !s.digitized)) return 'pdf-only';
  if (context.sheets.length > 0) return 'outside-zone';
  if (context.linesNearby > 0) return 'line-only';
  if (context.elevationsNearby > 0) return 'elevations-only';
  return 'none';
}
