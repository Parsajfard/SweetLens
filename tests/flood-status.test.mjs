// Synthetic geometry only lives in tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bboxPolygon, featureCollection, lineString, point } from '@turf/turf';
import { legacyFloodClass, floodClassLabel } from '../src/analysis/floodClasses.js';
import { floodMappingStatus } from '../src/api/floodContext.js';
import { clearTileCache } from '../src/api/floodTiles.js';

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

test('context lookup (tiles): sheet cover, PDF-only flag, nearby lines and points, each counted once', async () => {
  // lot: ~800 m square near Sorel
  const lot = featureCollection([bboxPolygon([-73.10, 46.00, -73.09, 46.007])]);
  const sheetA = { ...bboxPolygon([-73.2, 45.9, -73.095, 46.1]), properties: { layer: 'sheet', OBJECTID: 1, No_Carte: 'A', NO_RAPPORT: 'R-DIG', url: 'https://x/A.pdf' } };
  const tileWest = featureCollection([
    // sheet covering the west half, from a digitized report
    sheetA,
    // sheet covering the east half, PDF only
    { ...bboxPolygon([-73.095, 45.9, -73.0, 46.1]), properties: { layer: 'sheet', OBJECTID: 2, No_Carte: 'B', NO_RAPPORT: 'R-PDF', url: 'https://x/B.pdf' } },
    // sheet far away
    { ...bboxPolygon([-72.0, 45.0, -71.9, 45.1]), properties: { layer: 'sheet', OBJECTID: 3, No_Carte: 'C', NO_RAPPORT: 'R-DIG' } },
    { ...lineString([[-73.1, 46.0075], [-73.095, 46.0075]]), properties: { layer: 'line', OBJECTID: 10 } }, // ~55 m north (west piece)
    { ...lineString([[-73.1, 46.02], [-73.09, 46.02]]), properties: { layer: 'line', OBJECTID: 11 } },     // ~1.4 km north
    { ...point([-73.095, 46.012]), properties: { layer: 'elevation', OBJECTID: 20 } },                     // ~550 m
    { ...point([-73.095, 46.03]), properties: { layer: 'elevation', OBJECTID: 21 } },                      // ~2.6 km
  ]);
  // neighbouring tile: a copy of sheet A (sheets are copied whole) and the other piece of line 10
  const tileEast = featureCollection([sheetA, { ...lineString([[-73.095, 46.0075], [-73.09, 46.0075]]), properties: { layer: 'line', OBJECTID: 10 } }]);
  const index = {
    cellDeg: 0.25,
    metadata: { digitizedReports: ['R-DIG'] },
    tiles: { west: { bbox: [-73.25, 45.9, -73.095, 46.1] }, east: { bbox: [-73.095, 45.9, -73.0, 46.1] }, far: { bbox: [-72, 45, -71.9, 45.1] } },
  };
  const realFetch = globalThis.fetch;
  const requested = [];
  globalThis.fetch = async (url) => {
    const name = String(url).split('/').pop();
    requested.push(name);
    const body = { 'index.json': index, 'west.geojson': tileWest, 'east.geojson': tileEast }[name];
    return body ? new Response(JSON.stringify(body)) : new Response('', { status: 404 });
  };
  try {
    clearTileCache();
    const { fetchFloodContext } = await import(`../src/api/floodContext.js?case=${Math.random()}`);
    const c = await fetchFloodContext(lot);
    assert.deepEqual(c.sheets.map((s) => [s.number, s.digitized, Math.round(s.coverPct)]), [['A', true, 50], ['B', false, 50]].sort((a, b) => b[2] - a[2]));
    assert.equal(c.linesNearby, 1);
    assert.equal(c.elevationsNearby, 1);
    assert.equal(floodMappingStatus('no-polygon', c), 'pdf-only');
    assert.ok(!requested.includes('far.geojson'), 'tiles away from the lot are not fetched');
  } finally {
    globalThis.fetch = realFetch;
  }
});
