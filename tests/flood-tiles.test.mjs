import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tilesFor, loadTilesFor, clearTileCache } from '../src/api/floodTiles.js';
import { FLOOD_TILE_DEG } from '../src/config.js';

const INDEX = {
  cellDeg: 0.25,
  metadata: {},
  tiles: {
    '-293_184': { bbox: [-73.25, 46.0, -73.0, 46.2] },
    '-292_184': { bbox: [-73.0, 46.0, -72.8, 46.2] },
    '-290_180': { bbox: [-72.5, 45.0, -72.3, 45.2] },
  },
};
const piece = (id, extra = {}) => ({ type: 'Feature', properties: { OBJECTID: id, ...extra }, geometry: null });

test('only tiles whose data bbox meets the lot bbox are chosen', () => {
  assert.deepEqual(tilesFor(INDEX, [-73.1, 46.05, -73.05, 46.1]), ['-293_184']);
  assert.deepEqual(tilesFor(INDEX, [-73.01, 46.05, -72.99, 46.1]), ['-292_184', '-293_184']); // straddles the edge
  assert.deepEqual(tilesFor(INDEX, [-71, 47, -70.9, 47.1]), []);
});

test('tiles are fetched once and cached; features are combined and deduped by key', async () => {
  const realFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url) => {
    requests.push(String(url).split('/').pop());
    if (String(url).endsWith('index.json')) return new Response(JSON.stringify(INDEX));
    const tile = String(url).split('/').pop().replace('.geojson', '');
    const features = { '-293_184': [piece(1), piece(2, { layer: 'sheet' })], '-292_184': [piece(1), piece(2, { layer: 'sheet' })] }[tile];
    return new Response(JSON.stringify({ type: 'FeatureCollection', features }));
  };
  try {
    clearTileCache();
    const box = [-73.01, 46.05, -72.99, 46.1];
    // sheets are copied whole into each tile: same key → kept once
    const keyOf = (f, tile) => (f.properties.layer === 'sheet' ? `sheet ${f.properties.OBJECTID}` : `${f.properties.OBJECTID}@${tile}`);
    const first = await loadTilesFor('/data/t/', box, keyOf);
    assert.deepEqual(first.tiles, ['-292_184', '-293_184']);
    assert.equal(first.features.length, 3); // polygon 1 = two pieces (one per tile), sheet 2 once
    await loadTilesFor('/data/t/', box, keyOf);
    assert.deepEqual(requests.sort(), ['-292_184.geojson', '-293_184.geojson', 'index.json']); // second call: all from memory
  } finally {
    globalThis.fetch = realFetch;
    clearTileCache();
  }
});

test('committed tiles: every indexed tile exists, none is over 5 MB, the grid matches the config', () => {
  for (const dir of ['public/data/flood-tiles', 'public/data/flood-context-tiles']) {
    const index = JSON.parse(fs.readFileSync(`${dir}/index.json`, 'utf8'));
    assert.equal(index.cellDeg, FLOOD_TILE_DEG);
    const keys = Object.keys(index.tiles);
    assert.ok(keys.length > 100, `${dir}: only ${keys.length} tiles`);
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.geojson'));
    assert.deepEqual(files.map((f) => f.replace('.geojson', '')).sort(), [...keys].sort(), `${dir}: index and files differ`);
    for (const f of files) assert.ok(fs.statSync(`${dir}/${f}`).size < 5e6, `${dir}/${f} is over 5 MB`);
  }
});
