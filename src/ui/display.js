import { shortDate } from '../analysis/floodMapDate.js';

/*
 * Display-only helpers for the three views (no data fetching, no calculations –
 * those stay in src/api and src/analysis).
 */

/** Today's date, e.g. "Dec 14, 2026" */
export const todayLabel = () =>
  new Date().toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' });

/** Page title for a lot: the searched address, else the lot number */
export const propertyTitle = (address, lot) => address || (lot ? `Lot ${lot.number}` : '');

/** "Saint-Barthélemy, QC" from the municipality lookup */
export const placeLine = (municipality) =>
  municipality?.data ? `${municipality.data.name}, QC` : null;

/** Region chip on the maps: the lot's MRC */
export const regionLabel = (municipality) =>
  municipality?.data?.mrc ? `${municipality.data.mrc}, QC` : null;

/** Primary usage from the crop share already computed for the lot */
export function primaryUsage(crop) {
  if (!crop) return null;
  const note = `${fmtPct(crop.cropShareOfLot, 1)} cropland`;
  return crop.cropShareOfLot >= 0.5 ? { text: 'Cropland', note } : { text: 'Mostly non-cropland', note };
}

export const NOT_AVAILABLE = 'Not available';

// Fields in the wireframes that no source in the pipeline provides
export const FIELDS_WITHOUT_DATA = [
  { id: 'soil', label: 'Soil capability', reason: 'no soil-capability source is connected' },
  { id: 'zoning', label: 'Agricultural zoning', reason: 'no agricultural-zoning (CPTAQ) source is connected' },
  { id: 'cadastre-date', label: 'Cadastre update date', reason: 'the cadastre service does not report one' },
];

/** Everything the lender must still check: failing/partial sources + fields with no source */
export function missingData({ rows, address }) {
  const items = rows
    .filter((r) => r.tone === 'bad' || r.tone === 'warn')
    .map((r) => ({ label: r.label, detail: [r.status, r.note || r.source].filter(Boolean).join(' – ') }));
  if (!address) items.push({ label: 'Civic address', detail: 'lot was located by map click or lot number' });
  for (const f of FIELDS_WITHOUT_DATA) items.push({ label: f.label, detail: `${NOT_AVAILABLE} – ${f.reason}` });
  return items;
}

/*
 * Percent for display, always from the unrounded values.
 *   - one decimal: 99.7%
 *   - "100%" only when part and whole are the same value; otherwise capped at 99.9%
 *   - "0%" only when part is zero; otherwise at least 0.1%
 * "Same" allows for floating-point noise from the polygon maths (relative 1e-9; e.g. a fully
 * flooded lot's flooded area differs from the lot area by ~1e-11 ha).
 */
const SAME_RELATIVE = 1e-9;
export function fmtPct(part, whole) {
  if (part == null || whole == null || !Number.isFinite(part) || !(whole > 0)) return null;
  if (Math.abs(part - whole) <= SAME_RELATIVE * whole) return '100%';
  if (Math.abs(part) <= SAME_RELATIVE * whole) return '0%';
  const pct = (part / whole) * 100;
  const shown = Math.min(99.9, Math.max(0.1, Math.round(pct * 10) / 10));
  return `${shown.toFixed(1)}%`;
}

/** Tooltip / report text: how the flood answer was read, with the database file date for the local copy */
export function floodSourceDetail(flood) {
  if (!flood?.sourceAccess) return null;
  if (flood.sourceAccess === 'local copy') {
    const date = shortDate(flood.sourceFileDate);
    return `Local copy of the BDZI database, ${date ? `file dated ${date}` : 'file date unknown'}`;
  }
  return 'Live ministry map service';
}
