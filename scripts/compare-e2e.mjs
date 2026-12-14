// node scripts/compare-e2e.mjs e2e-results/a.json e2e-results/b.json
// Side-by-side table of two smoke-test runs; exit code 1 if any recorded value differs.
import fs from 'node:fs';

const [fa, fb] = process.argv.slice(2);
const [a, b] = [fa, fb].map((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
const label = (r) => new URL(r.baseURL).host;
const show = (v) => (v == null ? '—' : typeof v === 'object' ? Object.entries(v).map(([k, x]) => `${k}: ${x}`).join('; ') || '(none)' : String(v));

const FIELDS = [
  ['lotAreaHa', 'Lot area (ha)'],
  ['floodedHa', 'Flooded area (ha)'],
  ['floodedByClass', 'Flooded by class (ha)'],
  ['cultivatedHa', 'Cultivated (ha)'],
  ['exposedHa', 'Exposed cropland (ha)'],
  ['floodMapping', 'Flood-mapping status'],
  ['floodSource', 'Flood source'],
  ['floodMapDate', 'Flood map date (Assess)'],
  ['reportFloodMapDate', 'Flood map date (Report)'],
  ['mapAgeNote', 'Map-age note'],
  ['reportFloodSource', 'Flood data source (Report)'],
  ['cropYear', 'Crop year'],
  ['cachedData', 'Cached data badge'],
];

let mismatches = 0;
const rows = [];
for (const lot of new Set([...Object.keys(a.lots), ...Object.keys(b.lots)])) {
  for (const [key, name] of FIELDS) {
    const va = show(a.lots[lot]?.[key]);
    const vb = show(b.lots[lot]?.[key]);
    const same = va === vb;
    if (!same) mismatches++;
    rows.push(`| ${lot} | ${name} | ${va} | ${vb} | ${same ? '✓' : '✗ DIFFERENT'} |`);
  }
}
console.log(`| Lot | Value | ${label(a)} | ${label(b)} | Match |`);
console.log('|---|---|---|---|---|');
console.log(rows.join('\n'));
console.log(mismatches ? `\n${mismatches} value(s) differ.` : '\nAll values match.');
process.exit(mismatches ? 1 : 0);
