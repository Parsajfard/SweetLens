// Synthetic geometry only lives in tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bboxPolygon, featureCollection, lineString, point } from '@turf/turf';
import { legacyFloodClass, floodClassLabel } from '../src/analysis/floodClasses.js';
import { floodMappingStatus } from '../src/api/floodContext.js';

test('"- Pont" is grouped with its base class', () => {
  assert.equal(legacyFloodClass('Zone de grand courant'), '0-20');
  assert.equal(legacyFloodClass('Zone de grand courant - Pont'), '0-20');
  assert.equal(legacyFloodClass('Zone de faible courant – Pont'), '20-100');
  assert.equal(legacyFloodClass('Zone de crue 0-100 ans - Pont'), '0-100');
  assert.equal(legacyFloodClass('Zone de crue 0-20 ans'), '0-20');
  assert.equal(legacyFloodClass('Autre zone inondable'), 'other');
  assert.equal(legacyFloodClass('Zone de grand courant influencée par un barrage'), 'other');
  assert.equal(legacyFloodClass(undefined), 'other');
  assert.equal(floodClassLabel('20-100'), '20-100 yr (faible courant)');
});

const ctx = (o) => ({ sheets: [], linesNearby: 0, elevationsNearby: 0, ...o });
const sheet = (digitized) => ({ number: 'X', digitized, coverPct: 50 });

test('mapping status picks the most specific answer', () => {
  assert.equal(floodMappingStatus('flooded', null), 'in-zone');
  assert.equal(floodMappingStatus('unavailable', ctx({})), 'unknown');
  assert.equal(floodMappingStatus('no-polygon', null), 'unknown'); // context file failed
  assert.equal(floodMappingStatus('no-polygon', ctx({ sheets: [sheet(false)], linesNearby: 2 })), 'pdf-only');
  assert.equal(floodMappingStatus('no-polygon', ctx({ sheets: [sheet(true), sheet(false)] })), 'pdf-only');
  assert.equal(floodMappingStatus('no-polygon', ctx({ sheets: [sheet(true)], elevationsNearby: 3 })), 'outside-zone');
  assert.equal(floodMappingStatus('no-polygon', ctx({ linesNearby: 1, elevationsNearby: 4 })), 'line-only');
  assert.equal(floodMappingStatus('no-polygon', ctx({ elevationsNearby: 4 })), 'elevations-only');
  assert.equal(floodMappingStatus('no-polygon', ctx({})), 'none');
});

test('context lookup: sheet cover, PDF-only flag, nearby lines and points', async () => {
  // lot: ~800 m square near Sorel
  const lot = featureCollection([bboxPolygon([-73.10, 46.00, -73.09, 46.007])]);
  const ctxFile = featureCollection([
    // sheet covering the west half, from a digitized report
    { ...bboxPolygon([-73.2, 45.9, -73.095, 46.1]), properties: { layer: 'sheet', No_Carte: 'A', NO_RAPPORT: 'R-DIG', url: 'https://x/A.pdf' } },
    // sheet covering the east half, PDF only
    { ...bboxPolygon([-73.095, 45.9, -73.0, 46.1]), properties: { layer: 'sheet', No_Carte: 'B', NO_RAPPORT: 'R-PDF', url: 'https://x/B.pdf' } },
    // sheet far away
    { ...bboxPolygon([-72.0, 45.0, -71.9, 45.1]), properties: { layer: 'sheet', No_Carte: 'C', NO_RAPPORT: 'R-DIG' } },
    { ...lineString([[-73.1, 46.0075], [-73.09, 46.0075]]), properties: { layer: 'line' } }, // ~55 m north
    { ...lineString([[-73.1, 46.02], [-73.09, 46.02]]), properties: { layer: 'line' } },     // ~1.4 km north
    { ...point([-73.095, 46.012]), properties: { layer: 'elevation' } },                     // ~550 m
    { ...point([-73.095, 46.03]), properties: { layer: 'elevation' } },                      // ~2.6 km
  ]);
  ctxFile.metadata = { digitizedReports: ['R-DIG'] };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify(ctxFile));
  try {
    const { fetchFloodContext } = await import(`../src/api/floodContext.js?case=${Math.random()}`);
    const c = await fetchFloodContext(lot);
    assert.deepEqual(c.sheets.map((s) => [s.number, s.digitized, Math.round(s.coverPct)]), [['A', true, 50], ['B', false, 50]].sort((a, b) => b[2] - a[2]));
    assert.equal(c.linesNearby, 1);
    assert.equal(c.elevationsNearby, 1);
    assert.equal(floodMappingStatus('no-polygon', c), 'pdf-only');
  } finally {
    globalThis.fetch = realFetch;
  }
});
