import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withDemoFallback, isDemoLot } from '../src/demo/demoFallback.js';

console.warn = () => {};
const DEMO = '6 440 843';
const snapshot = { savedAt: '2026-12-14T00:00:00Z', results: { flood: { status: 'flooded', floodedHa: 62.77 }, lot: { number: DEMO } } };
const load = async () => snapshot;

test('demo lots come from config', () => {
  assert.ok(isDemoLot('6 440 843') && isDemoLot('5 433 018') && isDemoLot('5 985 136') && isDemoLot('4 825 986'));
  assert.ok(!isDemoLot('1 141 318'));
});

test('fast live answer is used as is', async () => {
  const r = await withDemoFallback(DEMO, 'flood', async () => ({ status: 'no-polygon' }), { load });
  assert.deepEqual(r, { value: { status: 'no-polygon' }, cached: false });
});

test('failing live call falls back to the snapshot', async () => {
  const r = await withDemoFallback(DEMO, 'flood', async () => { throw new Error('HTTP 500'); }, { load });
  assert.equal(r.cached, true);
  assert.equal(r.value.floodedHa, 62.77);
  assert.equal(r.reason, 'HTTP 500');
  assert.equal(r.savedAt, snapshot.savedAt);
});

test('slow live call (> timeout) falls back to the snapshot', async () => {
  const slow = () => new Promise((res) => setTimeout(() => res({ status: 'flooded', floodedHa: 1 }), 300));
  const r = await withDemoFallback(DEMO, 'flood', slow, { load, timeoutMs: 50 });
  assert.equal(r.cached, true);
  assert.match(r.reason, /no answer within/);
});

test('unusable live answer (e.g. flood unavailable) falls back', async () => {
  const r = await withDemoFallback(DEMO, 'flood', async () => ({ status: 'unavailable' }), {
    load, isUsable: (v) => v.status !== 'unavailable',
  });
  assert.equal(r.cached, true);
});

test('no snapshot: live error is rethrown; unusable live answer is kept', async () => {
  const noSnap = async () => { throw new Error('missing'); };
  await assert.rejects(withDemoFallback(DEMO, 'flood', async () => { throw new Error('HTTP 500'); }, { load: noSnap }), /HTTP 500/);
  const r = await withDemoFallback(DEMO, 'flood', async () => ({ status: 'unavailable' }), {
    load: noSnap, isUsable: (v) => v.status !== 'unavailable',
  });
  assert.deepEqual(r, { value: { status: 'unavailable' }, cached: false });
});

test('non-demo lots never use snapshots, even when live fails', async () => {
  let loaded = false;
  const spy = async () => { loaded = true; return snapshot; };
  await assert.rejects(withDemoFallback('1 141 318', 'flood', async () => { throw new Error('down'); }, { load: spy }), /down/);
  assert.equal(loaded, false);
});
