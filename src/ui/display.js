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
  const pct = Math.round(crop.cropShareOfLot * 100);
  return pct >= 50 ? { text: 'Cropland', note: `${pct}% cropland` } : { text: 'Mostly non-cropland', note: `${pct}% cropland` };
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
