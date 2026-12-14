// Live checks against the real services (cadastre, flood layers, crop inventory).
// Run with: npm run test:live   (needs internet; uses the local flood files in public/data)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fetchLotByNumber } from '../../src/api/cadastre.js';
import { lookupFlood } from '../../src/api/floodLookup.js';
import { analyseCropland } from '../../src/api/cropInventory.js';
import { floodExposure } from '../../src/analysis/floodExposure.js';
import { mapDateLabel, mapDateLong, mapAgeNote } from '../../src/analysis/floodMapDate.js';

// The app fetches /data/… from Vite; in Node, read those files from public/
const realFetch = globalThis.fetch;
globalThis.fetch = (url, opts) =>
  String(url).startsWith('/data/')
    ? Promise.resolve(new Response(fs.readFileSync(new URL(`../../public${url}`, import.meta.url))))
    : realFetch(url, opts);
console.log = () => {};
console.warn = () => {};
console.table = () => {};

async function analyse(lotNumber) {
  const lot = await fetchLotByNumber(lotNumber);
  assert.ok(lot, `lot ${lotNumber} not found`);
  const flood = await lookupFlood(lot.geojson);
  const crop = await analyseCropland(lot.geojson, flood.floodedGeojson);
  return { lot, flood, crop };
}

for (const lotNumber of ['4 825 986', '5 433 018']) {
  test(`lot ${lotNumber}: exposed ≤ flooded ≤ lot, cultivated ≤ lot`, { timeout: 120000 }, async () => {
    const { lot, flood, crop } = await analyse(lotNumber);
    assert.equal(flood.mapping, 'in-zone');
    assert.ok(flood.floodedHa > 0);
    assert.ok(crop.exposedHa <= flood.floodedHa + 1e-9, `exposed ${crop.exposedHa} > flooded ${flood.floodedHa}`);
    assert.ok(crop.exposedHa <= crop.cultivatedHa + 1e-9);
    assert.ok(crop.cultivatedHa <= lot.areaHa + 1e-9);
    assert.ok(flood.floodedHa <= lot.areaHa + 1e-9);
  });
}

test('lot 1 141 318: flood exposure is "Unknown - no flood mapping", not 0 ha', { timeout: 120000 }, async () => {
  const { flood, crop } = await analyse('1 141 318');
  assert.equal(flood.mapping, 'none');
  assert.deepEqual(floodExposure(flood.mapping, crop.exposedHa), { known: false, text: 'Unknown - no flood mapping' });
});

test('lot 6 440 843: flood map dated 1990 (report MH-90-05), flagged as old', { timeout: 120000 }, async () => {
  const lot = await fetchLotByNumber('6 440 843');
  const flood = await lookupFlood(lot.geojson);
  assert.equal(flood.mapping, 'in-zone');
  assert.equal(mapDateLabel(flood.mapReports), 'Flood map dated 1990 (report MH-90-05)');
  assert.equal(mapDateLong(flood.mapReports), 'September 1990 (report MH-90-05)');
  assert.match(mapAgeNote(flood.mapReports, new Date(2026, 11, 14)), /^Flood map is 36 years old\./);
  assert.doesNotMatch(flood.sourceLabel, /edition/);
});
