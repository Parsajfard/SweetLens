/*
 * Everything the assessment panel shows, derived from app state, in one testable place.
 * Each part reports its own state: 'loading' | 'error' | 'ready' (+ 'unknown' for exposure).
 */
import { floodExposure } from './floodExposure.js';

export const fmtHa = (ha) => `${ha.toFixed(1)} ha`;
const pct = (part, whole) => (whole > 0 ? (part / whole) * 100 : null);

// Flood mapping that lets us state a flood-exposed area (incl. a real 0)
const floodKnown = (flood) => flood && flood.status !== 'loading' && floodExposure(flood.mapping, 0).known;

const NO_MAPPING_TEXT = 'No flood mapping available - exposure unknown';
const UNAVAILABLE_TEXT = 'Flood data unavailable - exposure unknown';
const unknownFloodText = (flood) => (flood.mapping === 'unknown' ? UNAVAILABLE_TEXT : NO_MAPPING_TEXT);

/** Headline + the two exposure cards. */
export function exposureView({ flood, crop, cropLoading, cropError }) {
  if (!flood || flood.status === 'loading') return { state: 'loading' };
  if (!floodKnown(flood)) return { state: 'unknown', text: unknownFloodText(flood) };
  if (cropLoading || (!crop && !cropError)) return { state: 'loading', floodedHa: flood.floodedHa };
  if (cropError) {
    return { state: 'error', floodedHa: flood.floodedHa, text: 'Crop data unavailable - exposed cropland unknown' };
  }
  const exposedHa = flood.mapping === 'in-zone' ? crop.exposedHa : 0;
  return {
    state: 'ready',
    floodedHa: flood.mapping === 'in-zone' ? flood.floodedHa : 0,
    exposedHa,
    pctOfCultivated: pct(exposedHa, crop.cultivatedHa),
  };
}

export function headlineText(view) {
  if (view.state === 'unknown' || view.state === 'error') return `Exposed cropland: ${view.text.replace(/ - .*/, '')}`;
  if (view.state !== 'ready') return null;
  const share = view.pctOfCultivated === null ? 'no cultivated land' : `${view.pctOfCultivated.toFixed(0)}% of cultivated land`;
  return `Exposed cropland: ${fmtHa(view.exposedHa)} (${share})`;
}

/** Data completeness rows: { id, label, status, source, tone: 'ok' | 'warn' | 'bad' | 'pending', note? } */
export function completenessRows({ lot, lotLoading, lotError, flood, crop, cropLoading, cropError, preferredCropYear }) {
  const rows = [];

  rows.push(
    lotLoading
      ? { id: 'cadastre', label: 'Cadastre', status: 'checking…', tone: 'pending' }
      : lot
        ? { id: 'cadastre', label: 'Cadastre', status: 'Found', source: 'Cadastre du Québec (lots du cadastre rénové)', tone: 'ok' }
        : { id: 'cadastre', label: 'Cadastre', status: 'Not found', source: lotError || 'No lot at this location', tone: 'bad' }
  );
  if (!lot) return rows;

  if (!flood || flood.status === 'loading') {
    rows.push({ id: 'flood', label: 'Flood mapping', status: 'checking…', tone: 'pending' });
  } else if (flood.status === 'unavailable') {
    rows.push({ id: 'flood', label: 'Flood mapping', status: 'Unavailable', source: 'Flood services did not respond', tone: 'bad', note: UNAVAILABLE_TEXT });
  } else if (!floodKnown(flood)) {
    rows.push({ id: 'flood', label: 'Flood mapping', status: 'No mapping for this area', source: flood.mappingLabel, tone: 'bad', note: NO_MAPPING_TEXT });
  } else if (flood.source === 'regulatory') {
    rows.push({ id: 'flood', label: 'Flood mapping', status: 'Regulatory', source: flood.sourceLabel, tone: 'ok' });
  } else {
    rows.push({ id: 'flood', label: 'Flood mapping', status: 'Legacy only', source: flood.sourceLabel, tone: 'warn' });
  }

  if (cropLoading || (!crop && !cropError)) {
    rows.push({ id: 'crop', label: 'Crop inventory', status: 'checking…', tone: 'pending' });
  } else if (cropError) {
    rows.push({ id: 'crop', label: 'Crop inventory', status: 'Unavailable', source: 'AAFC Annual Crop Inventory', tone: 'bad' });
  } else {
    const fallback = crop.year !== preferredCropYear;
    rows.push({
      id: 'crop',
      label: 'Crop inventory',
      status: fallback ? `${crop.year} (${preferredCropYear} unavailable)` : String(crop.year),
      source: `AAFC Annual Crop Inventory ${crop.year}`,
      tone: fallback ? 'warn' : 'ok',
    });
  }
  return rows;
}

export const DISCLAIMER =
  'Preliminary assessment from public data. Cadastral outlines are not official boundaries; ' +
  'flood maps are indicative. Not a prediction of future losses.';
