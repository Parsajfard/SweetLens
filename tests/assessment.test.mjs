import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exposureView, headlineText, completenessRows, DISCLAIMER } from '../src/analysis/assessment.js';

const lot = { number: '6 440 843', areaHa: 90.66 };
const crop = { year: 2025, cultivatedHa: 89.84, exposedHa: 62.77, topCrops: [], pastureHa: 0 };
const inZone = { status: 'flooded', mapping: 'in-zone', mappingLabel: 'In mapped flood zone', source: 'local', sourceLabel: 'Legacy flood map (Données Québec), data version V2019-06', sourceAccess: 'local copy', sourceFileDate: '2022-07-28', floodedHa: 62.77, byHazard: [] };
const rowsFor = (o) => completenessRows({ lot, flood: inZone, crop, preferredCropYear: 2025, ...o });
const row = (rows, id) => rows.find((r) => r.id === id);

test('headline: exposed hectares and share of cultivated land', () => {
  const v = exposureView({ flood: inZone, crop });
  assert.equal(headlineText(v), 'Exposed cropland: 62.8 ha (70% of cultivated land)');
});

test('missing flood mapping is never shown as 0 ha', () => {
  for (const mapping of ['none', 'pdf-only', 'line-only', 'elevations-only']) {
    const flood = { status: 'no-polygon', mapping, mappingLabel: 'x', floodedHa: 0, byHazard: [] };
    const v = exposureView({ flood, crop: { ...crop, exposedHa: 0 } });
    assert.equal(v.state, 'unknown');
    assert.equal(v.text, 'No flood mapping available - exposure unknown');
    assert.doesNotMatch(headlineText(v), /0(\.0)? ha/);
    assert.equal(row(rowsFor({ flood }), 'flood').note, 'No flood mapping available - exposure unknown');
    assert.equal(row(rowsFor({ flood }), 'flood').status, 'No mapping for this area');
  }
});

test('flood services down → unknown, worded differently from "no mapping"', () => {
  const flood = { status: 'unavailable', mapping: 'unknown', floodedHa: 0, byHazard: [] };
  const v = exposureView({ flood, crop });
  assert.equal(v.text, 'Flood data unavailable - exposure unknown');
  assert.equal(row(rowsFor({ flood }), 'flood').status, 'Unavailable');
});

test('mapped but outside the zone → a real 0 ha', () => {
  const flood = { status: 'no-polygon', mapping: 'outside-zone', mappingLabel: 'Outside mapped flood zone', source: 'legacy', sourceLabel: 'Legacy flood map (Données Québec)', sourceAccess: 'live service', floodedHa: 0, byHazard: [] };
  const v = exposureView({ flood, crop: { ...crop, exposedHa: 0 } });
  assert.equal(headlineText(v), 'Exposed cropland: 0.0 ha (0% of cultivated land)');
  assert.equal(row(rowsFor({ flood }), 'flood').status, 'Legacy only');
});

test('crop failure does not hide the flood result', () => {
  const v = exposureView({ flood: inZone, crop: null, cropError: 'All crop inventory years failed' });
  assert.equal(v.state, 'error');
  assert.equal(v.floodedHa, 62.77); // flood card still has its number
  const rows = rowsFor({ crop: null, cropError: 'x' });
  assert.equal(row(rows, 'crop').status, 'Unavailable');
  assert.equal(row(rows, 'flood').status, 'Legacy only');
});

test('completeness rows: cadastre, regulatory, crop fallback year', () => {
  assert.equal(row(rowsFor({}), 'cadastre').status, 'Found');
  const notFound = completenessRows({ lot: null, lotError: 'No lot found with number 9 999 999.', preferredCropYear: 2025 });
  assert.deepEqual(notFound.map((r) => [r.id, r.status]), [['cadastre', 'Not found']]);
  assert.equal(row(rowsFor({ flood: { ...inZone, source: 'regulatory', sourceLabel: 'New-generation map' } }), 'flood').status, 'Regulatory');
  const fb = row(rowsFor({ crop: { ...crop, year: 2024 } }), 'crop');
  assert.equal(fb.status, '2024 (2025 unavailable)');
  assert.equal(fb.tone, 'warn');
});

test('loading states are per section', () => {
  const loadingFlood = exposureView({ flood: { status: 'loading' }, crop: null, cropLoading: true });
  assert.equal(loadingFlood.state, 'loading');
  assert.equal(row(rowsFor({ flood: { status: 'loading' }, crop: null, cropLoading: true }), 'cadastre').status, 'Found');
});

test('no cultivated land → share says so instead of dividing by zero', () => {
  const v = exposureView({ flood: inZone, crop: { ...crop, cultivatedHa: 0, exposedHa: 0 } });
  assert.equal(headlineText(v), 'Exposed cropland: 0.0 ha (no cultivated land)');
});

test('disclaimer text', () => {
  assert.equal(DISCLAIMER, 'Preliminary assessment from public data. Cadastral outlines are not official boundaries; flood maps are indicative. Not a prediction of future losses.');
});
