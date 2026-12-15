// Synthetic flood polygons live here only, never in the app.
// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { area, bboxPolygon, featureCollection } from '@turf/turf';
import { analyseFlood } from '../src/analysis/flood.js';
import { clearTileCache } from '../src/api/floodTiles.js';

// A 1 km × 1 km-ish square lot near Sorel
const LOT_BBOX = [-73.1, 46.0, -73.087, 46.009];
const lot = featureCollection([bboxPolygon(LOT_BBOX, { properties: { NO_LOT: 'TEST' } })]);
const lotHa = area(lot) / 10000;
const [w, s, e, n] = LOT_BBOX;
const dx = e - w;
const strip = (x0, x1, Description) =>
  bboxPolygon([w + dx * x0, s - 0.01, w + dx * x1, n + 0.01], { properties: { Description } });
const hazardOf = (p) => p.Description;

test('flood polygons are clipped to the lot and unioned', () => {
  const r = analyseFlood(
    lot,
    [
      strip(-1, 0.3, 'Zone de grand courant'), // west 30%, extends past the lot
      strip(0.2, 0.5, 'Zone de faible courant'), // overlaps the first
    ],
    hazardOf
  );
  assert.ok(Math.abs(r.percentOfLot - 50) < 0.5, `expected ~50%, got ${r.percentOfLot}`);
  assert.ok(Math.abs(r.floodedHa - lotHa / 2) < lotHa * 0.005);
  assert.equal(r.byHazard.length, 2);
  const grand = r.byHazard.find((h) => h.hazard === 'Zone de grand courant');
  assert.ok(Math.abs(grand.percentOfLot - 30) < 0.5);
});

test('polygons outside the lot add nothing', () => {
  const r = analyseFlood(lot, [strip(2, 3, 'Zone de grand courant')], hazardOf);
  assert.equal(r.floodedGeojson, null);
  assert.equal(r.floodedHa, 0);
  assert.deepEqual(r.byHazard, []);
});

test('no flood features gives an empty result', () => {
  const r = analyseFlood(lot, [], hazardOf);
  assert.equal(r.floodedHa, 0);
  assert.equal(r.percentOfLot, 0);
});

test('invalid geometry does not crash', () => {
  const broken = { type: 'Feature', properties: { Description: 'x' }, geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 1]]] } };
  const nothing = { type: 'Feature', properties: {}, geometry: null };
  const r = analyseFlood(lot, [broken, nothing, strip(0, 0.25, 'Zone de grand courant')], hazardOf);
  assert.ok(Math.abs(r.percentOfLot - 25) < 0.5);
});

// ---- Lookup order and outcomes (network mocked) --------------------------------

const realFetch = globalThis.fetch;
const geojsonResponse = (features) =>
  new Response(JSON.stringify({ type: 'FeatureCollection', features }));
const downPage = () => new Response('<html>Erreur de l’application ArcGIS Web Adaptor</html>');
// Local copy = tiles: index.json lists one tile covering the test lot; the tile holds `features`
const LOCAL_INDEX = {
  cellDeg: 0.25,
  metadata: { versions: ['V2021-03'], dataVersion: 'V2021-03', fileDate: '2021-04-02' },
  tiles: { '-293_184': { bbox: [-73.25, 46, -73, 46.25] } },
};
const localFile = (features) => (opts, url) =>
  url.endsWith('index.json')
    ? new Response(JSON.stringify(LOCAL_INDEX))
    : new Response(JSON.stringify({ type: 'FeatureCollection', features }));

async function lookupWith(handlers) {
  const calls = [];
  globalThis.fetch = async (url, opts) => {
    const u = String(url);
    const which = u.includes('Cadre_reg') ? 'regulatory' : u.includes('Themes_publics') ? 'legacy' : 'local';
    if (!calls.includes(which)) calls.push(which);
    const answer = await handlers[which](opts, u);
    return typeof answer === 'function' ? answer(opts, u) : answer; // localFile(...) answers per URL
  };
  try {
    // fresh modules and an empty tile cache per scenario, so loaded tiles don't leak between tests
    clearTileCache();
    const mod = await import(`../src/api/floodZones.js?case=${Math.random()}`);
    return { result: await mod.fetchFloodZones(lot), calls };
  } finally {
    globalThis.fetch = realFetch;
  }
}

const inLot = [strip(0, 0.4, 'Zone de grand courant')];

test('regulatory found → used, nothing else called', async () => {
  const { result, calls } = await lookupWith({ regulatory: () => geojsonResponse([{ ...inLot[0], properties: { ALEA: 3 } }]) });
  assert.equal(result.status, 'flooded');
  assert.equal(result.source, 'regulatory');
  assert.equal(result.sourceLabel, 'New-generation map');
  assert.deepEqual(calls, ['regulatory']);
});

test('regulatory empty, legacy found → legacy (live)', async () => {
  const { result, calls } = await lookupWith({
    regulatory: () => geojsonResponse([]),
    legacy: () => geojsonResponse(inLot),
  });
  assert.equal(result.source, 'legacy');
  assert.equal(result.sourceLabel, 'Legacy flood map (Données Québec)'); // test polygons carry no Version
  assert.equal(result.sourceAccess, 'live service');
  assert.equal(result.sourceFileDate, null);
  assert.deepEqual(calls, ['regulatory', 'legacy']);
});

test('regulatory empty, legacy empty → no polygon (local file not consulted)', async () => {
  const { result, calls } = await lookupWith({
    regulatory: () => geojsonResponse([]),
    legacy: () => geojsonResponse([]),
  });
  assert.equal(result.status, 'no-polygon');
  assert.deepEqual(calls, ['regulatory', 'legacy']);
});

test('legacy down → local copy found, labelled with the data version (never an "edition")', async () => {
  const { result } = await lookupWith({
    regulatory: () => geojsonResponse([]),
    legacy: downPage,
    local: () => localFile(inLot),
  });
  assert.equal(result.status, 'flooded');
  assert.equal(result.source, 'local');
  assert.equal(result.sourceLabel, 'Legacy flood map (Données Québec), data version V2021-03');
  assert.equal(result.sourceAccess, 'local copy');
  assert.equal(result.sourceFileDate, '2021-04-02');
  assert.doesNotMatch(result.sourceLabel, /edition/);
});

test('legacy timeout → local copy empty → no polygon, not unavailable', async () => {
  const { result } = await lookupWith({
    regulatory: () => geojsonResponse([]),
    legacy: () => Promise.reject(Object.assign(new Error('timed out'), { name: 'TimeoutError' })),
    local: () => localFile([strip(5, 6, 'Zone de grand courant')]),
  });
  assert.equal(result.status, 'no-polygon');
  assert.equal(result.source, 'local');
  const legacy = result.outcomes.find((o) => o.id === 'legacy');
  assert.equal(legacy.outcome, 'unavailable');
  assert.match(legacy.error, /within 5 s/);
});

test('regulatory down and nothing found → unavailable, never "no polygon"', async () => {
  const { result } = await lookupWith({
    regulatory: () => new Response('', { status: 503 }),
    legacy: downPage,
    local: () => localFile([]),
  });
  assert.equal(result.status, 'unavailable');
  assert.equal(result.source, 'none');
});

test('lot where the province-wide tiles have nothing → local copy answers "empty" (no polygon)', async () => {
  const montreal = featureCollection([bboxPolygon([-73.58, 45.5, -73.57, 45.505])]);
  const requested = [];
  globalThis.fetch = async (url) => {
    const u = String(url);
    requested.push(u);
    if (u.includes('Cadre_reg')) return geojsonResponse([]);
    if (u.includes('Themes_publics')) return downPage();
    if (u.endsWith('index.json')) return new Response(JSON.stringify(LOCAL_INDEX));
    throw new Error(`unexpected request ${u}`);
  };
  try {
    clearTileCache();
    const mod = await import(`../src/api/floodZones.js?case=${Math.random()}`);
    const result = await mod.fetchFloodZones(montreal);
    assert.equal(result.status, 'no-polygon');
    assert.equal(result.outcomes.find((o) => o.id === 'local').outcome, 'empty');
    assert.ok(!requested.some((u) => u.endsWith('.geojson')), 'no tile should be fetched: none meets the lot');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('tiles unreachable → local copy unavailable → unavailable, never "no polygon"', async () => {
  const { result } = await lookupWith({
    regulatory: () => geojsonResponse([]),
    legacy: downPage,
    local: () => new Response('not found', { status: 404 }),
  });
  assert.equal(result.status, 'unavailable');
  assert.match(result.outcomes.find((o) => o.id === 'local').error, /HTTP 404/);
});
