import { fetchFloodZones } from './floodZones.js';
import { fetchFloodContext, floodMappingStatus, FLOOD_MAPPING_LABELS } from './floodContext.js';
import { analyseFlood } from '../analysis/flood.js';

/**
 * Full flood step for a lot. Never throws.
 * Returns {
 *   status: 'flooded' | 'no-polygon' | 'unavailable',
 *   mapping: 'in-zone' | 'pdf-only' | 'outside-zone' | 'line-only' | 'elevations-only' | 'none' | 'unknown',
 *   mappingLabel,
 *   source, sourceLabel, outcomes,                 – which flood source answered (floodZones.js)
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
    mapping,
    mappingLabel: FLOOD_MAPPING_LABELS[mapping],
    sheets: context?.sheets ?? [],
    linesNearby: context?.linesNearby ?? 0,
    elevationsNearby: context?.elevationsNearby ?? 0,
    contextError,
  };
}
