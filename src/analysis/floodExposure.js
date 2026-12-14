/*
 * How to report exposed cropland for a flood mapping status (see api/floodContext.js).
 * Only two statuses give a real number:
 *   in-zone      – the flooded part is mapped              → exposed hectares
 *   outside-zone – a digitized map covers the lot, no zone → 0 ha (a real zero)
 * Everything else means the flood extent on this lot is not mapped: exposure is unknown.
 */
const UNKNOWN_REASONS = {
  none: 'no flood mapping',
  'pdf-only': 'flood map is PDF only',
  'line-only': 'only a high-water line is mapped',
  'elevations-only': 'only flood elevations are mapped',
  unknown: 'flood data unavailable',
};

/** → { known: true, ha } or { known: false, text: 'Unknown - …' } */
export function floodExposure(mapping, exposedHa) {
  if (mapping === 'in-zone') return { known: true, ha: exposedHa };
  if (mapping === 'outside-zone') return { known: true, ha: 0 };
  return { known: false, text: `Unknown - ${UNKNOWN_REASONS[mapping] ?? 'flood data unavailable'}` };
}
