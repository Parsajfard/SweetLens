import { fetchFloodZones } from './floodZones.js';
import { fetchFloodContext, floodMappingStatus, FLOOD_MAPPING_LABELS } from './floodContext.js';
import { analyseFlood } from '../analysis/flood.js';
import { overlappingMapReports } from '../analysis/floodMapDate.js';

/**
 * Full flood step for a lot. Never throws.
 * Returns {
 *   status: 'flooded' | 'no-polygon' | 'unavailable',
 *   mapping: 'in-zone' | 'pdf-only' | 'outside-zone' | 'line-only' | 'elevations-only' | 'none' | 'unknown',
 *   mappingLabel,
 *   source, sourceLabel, sourceAccess, sourceFileDate, outcomes – which flood source answered (floodZones.js)
 *   mapReports: [{ report, raw, year, month, ha }] – the flood maps covering the lot (their own Date_rapport)
 *   floodedGeojson, floodedHa, percentOfLot,
 *   byHazard: [{ hazard, ha, percentOfLot }],      – split by recurrence class
 *   skipped,
 *   sheets: [{ number, name, report, scale, url, digitized, coverPct }],
 *   linesNearby, elevationsNearby, contextError
 * }
 */
export async function lookupFlood(lotGeojson) {
  let polygons;
  try {
    polygons = await fetchFloodZones(lotGeojson);
  } catch (err) {
    console.error(err);
    polygons = { status: 'unavailable', source: 'none', features: [], hazardOf: () => null, outcomes: [] };
  }
  const { features, hazardOf, ...result } = polygons;

  let analysis = { floodedGeojson: null, floodedHa: 0, percentOfLot: 0, byHazard: [], skipped: 0 };
  if (features.length) {
    try {
      analysis = analyseFlood(lotGeojson, features, hazardOf);
    } catch (err) {
      // Polygons were found but could not be processed: the flooded area is unknown
      console.error('Flood geometry analysis failed:', err);
      result.status = 'unavailable';
    }
  }

  // Which flood maps (reports) cover the lot, with their own dates
  let mapReports = [];
  if (features.length && result.status === 'flooded') {
    try {
      mapReports = overlappingMapReports(lotGeojson, features);
    } catch (err) {
      console.warn('Could not list the flood maps covering the lot:', err);
    }
  }

  // Map sheets / lines / elevations: needed to qualify "no polygon", and the sheet
  // PDFs are useful for flooded lots too (to check against the official map)
  let context = null;
  let contextError = null;
  if (result.status !== 'unavailable') {
    try {
      context = await fetchFloodContext(lotGeojson);
    } catch (err) {
      console.warn(err);
      contextError = err.message;
    }
  }
  const mapping = floodMappingStatus(result.status, context);

  return {
    ...result,
    ...analysis,
    mapReports,
    mapping,
    mappingLabel: FLOOD_MAPPING_LABELS[mapping],
    sheets: context?.sheets ?? [],
    linesNearby: context?.linesNearby ?? 0,
    elevationsNearby: context?.elevationsNearby ?? 0,
    contextError,
  };
}
