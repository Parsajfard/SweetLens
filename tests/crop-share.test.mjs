import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summariseCrops, PASTURE_CODE } from '../src/analysis/cropShare.js';
import { floodExposure } from '../src/analysis/floodExposure.js';
import { CROP_CLASSES } from '../src/config.js';

// Remapped codes: 29 corn, 40 soybeans, 12 pasture, 1 water, 73 broadleaf forest
test('cultivated = lot area × crop share', () => {
  const r = summariseCrops({ lotHa: 10, lotCounts: { 29: 60, 1: 20, 73: 20 } });
  assert.equal(r.cultivatedHa, 6);
  assert.equal(r.exposedHa, 0); // no flooded part
});

test('exposed = flooded area × crop share of the flooded part, not pixel area', () => {
  // flooded strip: 7.41 ha true area, but its pixels (edge pixels included) would give more
  const r = summariseCrops({ lotHa: 12, lotCounts: { 40: 120 }, floodedHa: 7.41, floodCounts: { 40: 95, 1: 5 } });
  assert.ok(Math.abs(r.exposedHa - 7.41 * 0.95) < 1e-9);
  assert.ok(r.exposedHa <= 7.41);
});

test('caps: exposed ≤ min(flooded, cultivated), cultivated ≤ lot area', () => {
  // flooded part is all crop, but the lot overall is mostly forest → exposed capped at cultivated
  const r = summariseCrops({ lotHa: 10, lotCounts: { 40: 10, 73: 90 }, floodedHa: 5, floodCounts: { 40: 100 } });
  assert.equal(r.cultivatedHa, 1);
  assert.equal(r.exposedHa, 1);
  const all = summariseCrops({ lotHa: 10, lotCounts: { 40: 100 }, floodedHa: 3, floodCounts: { 40: 100 } });
  assert.equal(all.cultivatedHa, 10);
  assert.equal(all.exposedHa, 3);
});

test('pasture counts as cultivated but is not in the top crops', () => {
  const r = summariseCrops({ lotHa: 10, lotCounts: { [PASTURE_CODE]: 50, 29: 30, 40: 10, 73: 10 } });
  assert.equal(r.cultivatedHa, 9);
  assert.equal(r.pastureHa, 5);
  assert.deepEqual(r.topCrops.map((c) => c.name), ['Corn for grain', 'Soybeans']);
});

test('empty histogram (lot outside the raster) gives zeros, not NaN', () => {
  const r = summariseCrops({ lotHa: 10, lotCounts: {} });
  assert.equal(r.cultivatedHa, 0);
  assert.equal(r.pastureHa, 0);
});

test('cropland list has no water, urban, wetland, shrub, grassland or forest class', () => {
  const banned = /water|urban|wetland|shrub|forest|conifer|broadleaf|mixedwood|grassland|exposed|peat|cloud|greenhouse/i;
  assert.deepEqual(Object.values(CROP_CLASSES).filter((n) => banned.test(n)), []);
  assert.equal(CROP_CLASSES[PASTURE_CODE], 'Pasture/forages');
  assert.equal(Object.keys(CROP_CLASSES).length, 61);
});

test('exposure is a number only when the flood status is known', () => {
  assert.deepEqual(floodExposure('in-zone', 4.2), { known: true, ha: 4.2 });
  assert.deepEqual(floodExposure('outside-zone', 0), { known: true, ha: 0 });
  assert.equal(floodExposure('none', 0).text, 'Unknown - no flood mapping');
  assert.equal(floodExposure('pdf-only', 0).text, 'Unknown - flood map is PDF only');
  assert.equal(floodExposure('elevations-only', 0).known, false);
  assert.equal(floodExposure('unknown', 0).text, 'Unknown - flood data unavailable');
});
