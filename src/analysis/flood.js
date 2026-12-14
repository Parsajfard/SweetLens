import { area, featureCollection, intersect, union } from '@turf/turf';
import { floodClassOrder } from './floodClasses.js';

/** Union features one by one, skipping any that turf can't handle. */
function safeUnion(features) {
  if (features.length === 0) return null;
  if (features.length === 1) return features[0];
  try {
    return union(featureCollection(features));
  } catch (err) {
    console.warn('Union of all pieces failed, merging one by one:', err);
  }
  let result = null;
  for (const f of features) {
    try {
      result = result ? union(featureCollection([result, f])) ?? result : f;
    } catch (err) {
      console.warn('Skipping a piece that could not be merged:', err);
    }
  }
  return result;
}

const hectares = (feature) => {
  try {
    return feature ? area(feature) / 10000 : 0;
  } catch {
    return 0;
  }
};

/**
 * Clip flood polygons to the lot, union them and measure them.
 * Returns {
 *   floodedGeojson: Feature (Polygon/MultiPolygon) or null,
 *   floodedHa, percentOfLot,
 *   byHazard: [{ hazard, ha, percentOfLot }]  (in class order, see floodClasses.js),
 *   skipped: number of flood polygons with unusable geometry
 * }
 */
export function analyseFlood(lotGeojson, floodFeatures, hazardOf) {
  const lotHa = hectares(lotGeojson);
  const lotShape = safeUnion(lotGeojson.features);

  const pieces = [];
  let skipped = 0;
  for (const feature of floodFeatures) {
    try {
      const piece = intersect(featureCollection([lotShape, feature]));
      if (piece) {
        piece.properties = { hazard: hazardOf(feature.properties || {}) };
        pieces.push(piece);
      }
    } catch (err) {
      skipped += 1;
      console.warn('Skipping a flood polygon with invalid geometry:', err, feature);
    }
  }

  const floodedGeojson = safeUnion(pieces);
  const floodedHa = hectares(floodedGeojson);
  const pct = (ha) => (lotHa > 0 ? (ha / lotHa) * 100 : 0);

  const groups = new Map();
  for (const piece of pieces) {
    const key = piece.properties.hazard;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(piece);
  }
  const byHazard = [...groups.entries()]
    .map(([hazard, list]) => {
      const ha = hectares(safeUnion(list));
      return { hazard, ha, percentOfLot: pct(ha) };
    })
    .sort((a, b) => floodClassOrder(a.hazard) - floodClassOrder(b.hazard) || b.ha - a.ha);

  return {
    floodedGeojson,
    floodedHa,
    percentOfLot: pct(floodedHa),
    byHazard,
    skipped,
  };
}
