/*
 * Dates of the flood maps that cover a lot, from each polygon's own `Date_rapport` field
 * (BDZI: "Mois et année du rapport actif"). Nothing is inferred: a value that is not a date
 * ("so", "<Null>", empty, or a source without the field) gives "Map date unknown".
 * `date_debut` is deliberately not used: its meaning is not confirmed.
 */
import { area, featureCollection, intersect, union } from '@turf/turf';

export const MAP_AGE_FLAG_YEARS = 20;
// Ignore slivers along the lot edge (simplification noise) when listing the maps that cover a lot
export const MIN_OVERLAP_M2 = 100;

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS_SHORT = MONTHS.map((m) => m.slice(0, 3));

/** "1990-09-01" → { year: 1990, month: 9 }, "2006" → { year: 2006, month: null }, anything else → null */
export function parseReportDate(raw) {
  const s = String(raw ?? '').trim();
  let m = s.match(/^((?:19|20)\d\d)-(0[1-9]|1[0-2])(?:-\d\d)?$/);
  if (m) return { year: Number(m[1]), month: Number(m[2]) };
  m = s.match(/^((?:19|20)\d\d)$/);
  if (m) return { year: Number(m[1]), month: null };
  return null;
}

/** Report number, or null for an empty or placeholder value ("<Null>", "null", "so" = sans objet) */
export function reportNumber(raw) {
  const s = String(raw ?? '').trim();
  return !s || /^(<null>|null|s\.?o\.?|n\/?a)$/i.test(s) ? null : s;
}

/**
 * Reports of the flood polygons that really overlap the lot.
 * Returns [{ report, raw, year, month, ha }] (one entry per report + date), largest overlap first.
 */
export function overlappingMapReports(lotGeojson, floodFeatures) {
  let lotShape;
  try {
    lotShape = lotGeojson.features.length > 1 ? union(featureCollection(lotGeojson.features)) : lotGeojson.features[0];
  } catch {
    lotShape = lotGeojson.features[0];
  }
  const byKey = new Map();
  const add = (feature, m2) => {
    const p = feature.properties || {};
    const report = reportNumber(p.No_rapport);
    const raw = p.Date_rapport ?? null;
    const key = `${report}|${raw}`;
    const entry = byKey.get(key) ?? { report, raw, ...(parseReportDate(raw) ?? { year: null, month: null }), ha: 0 };
    entry.ha += m2 / 10000;
    byKey.set(key, entry);
  };
  // Pieces of one polygon (cut at tile edges) share an OBJECTID: add them up first
  const byPolygon = new Map();
  floodFeatures.forEach((feature, i) => {
    try {
      const piece = intersect(featureCollection([lotShape, feature]));
      if (!piece) return;
      const id = feature.properties?.OBJECTID ?? `#${i}`;
      const prev = byPolygon.get(id);
      byPolygon.set(id, [prev?.[0] ?? feature, (prev?.[1] ?? 0) + area(piece)]);
    } catch {
      /* unusable geometry: analyseFlood already reports it as skipped */
    }
  });
  const overlaps = [...byPolygon.values()];
  const real = overlaps.filter(([, m2]) => m2 >= MIN_OVERLAP_M2);
  for (const [feature, m2] of real.length ? real : overlaps) add(feature, m2);
  return [...byKey.values()].sort((a, b) => b.ha - a.ha);
}

const dated = (reports) => (reports ?? []).filter((r) => r.year != null);
const reportList = (reports) => [...new Set(reports.map((r) => r.report).filter(Boolean))];

/** Per-lot label: "Flood map dated 1990 (report MH-90-05)" | "Flood maps dated 1990–2004 (reports A, B)" | "Map date unknown" */
export function mapDateLabel(reports) {
  const known = dated(reports);
  if (!known.length) return 'Map date unknown';
  const years = [...new Set(known.map((r) => r.year))].sort((a, b) => a - b);
  const names = reportList(known);
  const span = years.length === 1 ? String(years[0]) : `${years[0]}–${years[years.length - 1]}`;
  const which = names.length ? ` (report${names.length > 1 ? 's' : ''} ${names.join(', ')})` : '';
  const partly = known.length < reports.length ? '; some map dates unknown' : '';
  return `Flood map${years.length > 1 || names.length > 1 ? 's' : ''} dated ${span}${which}${partly}`;
}

/** Report screen: "September 1990 (report MH-90-05)"; several maps joined with "; " */
export function mapDateLong(reports) {
  const known = dated(reports);
  if (!known.length) return 'Map date unknown';
  const seen = new Set();
  const parts = [];
  for (const r of [...known].sort((a, b) => b.year - a.year || (b.month ?? 0) - (a.month ?? 0))) {
    const text = `${r.month ? `${MONTHS[r.month - 1]} ` : ''}${r.year}${r.report ? ` (report ${r.report})` : ''}`;
    if (!seen.has(text)) parts.push(text), seen.add(text);
  }
  if (known.length < reports.length) parts.push('other map dates unknown');
  return parts.join('; ');
}

/** Whole years from the newest overlapping map to `today` (month-precise when the month is known), or null */
export function mapAgeYears(reports, today = new Date()) {
  const known = dated(reports);
  if (!known.length) return null;
  const newest = known.reduce((a, b) => (b.year > a.year || (b.year === a.year && (b.month ?? 1) > (a.month ?? 1)) ? b : a));
  const y = today.getFullYear();
  const m = today.getMonth() + 1;
  return y - newest.year - (newest.month && m < newest.month ? 1 : 0);
}

/** Amber note when the newest overlapping map is more than 20 years old, else null */
export function mapAgeNote(reports, today = new Date()) {
  const age = mapAgeYears(reports, today);
  if (age == null || age <= MAP_AGE_FLAG_YEARS) return null;
  return `Flood map is ${age} years old. New-generation maps are being published gradually and may change this result.`;
}

/** "2022-07-28" → "28 Jul 2022" */
export function shortDate(iso) {
  const m = String(iso ?? '').match(/^(\d{4})-(\d\d)-(\d\d)/);
  return m ? `${Number(m[3])} ${MONTHS_SHORT[Number(m[2]) - 1]} ${m[1]}` : null;
}
