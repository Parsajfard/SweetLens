import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { handleProxy, checkTarget, ALLOWED_HOSTS } from '../api/proxy.js';
import { apiUrl } from '../src/api/http.js';

const realFetch = globalThis.fetch;
afterEach(() => (globalThis.fetch = realFetch));
const proxied = (target, init) => new Request(`http://localhost/api/proxy?url=${encodeURIComponent(target)}`, init);
const CADASTRE = 'https://geo.environnement.gouv.qc.ca/donnees/rest/services/Reference/Cadastre_allege/MapServer/0/query?where=1%3D0&f=json';

test('allow-list is exactly the five service hosts', () => {
  assert.deepEqual([...ALLOWED_HOSTS].sort(), [
    'agriculture.canada.ca', 'geo.environnement.gouv.qc.ca', 'servicescarto.mern.gouv.qc.ca',
    'www.agr.gc.ca', 'www.servicesgeo.enviroweb.gouv.qc.ca',
  ]);
});

test('refuses other hosts, look-alikes, http, ports, credentials, bad input', () => {
  for (const [url, why] of [
    ['https://example.com/x', /host not allowed/],
    ['https://geo.environnement.gouv.qc.ca.evil.com/x', /host not allowed/],
    ['https://evil.com/?https://www.agr.gc.ca', /host not allowed/],
    ['http://www.agr.gc.ca/x', /https/],
    ['https://www.agr.gc.ca:8443/x', /port/],
    ['https://user:pw@www.agr.gc.ca/x', /credentials/],
    ['not a url', /valid/],
    [null, /missing/],
  ]) assert.match(checkTarget(url), why, String(url));
  assert.ok(checkTarget(CADASTRE) instanceof URL);
});

test('GET is forwarded and answered with CORS headers', async () => {
  let seen;
  globalThis.fetch = async (url, init) => {
    seen = { url: String(url), init };
    return new Response('{"features":[]}', { status: 200, headers: { 'content-type': 'application/json', 'set-cookie': 'x=1' } });
  };
  const res = await handleProxy(proxied(CADASTRE));
  assert.equal(seen.url, CADASTRE);
  assert.equal(seen.init.method, 'GET');
  assert.equal(seen.init.redirect, 'manual');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  assert.equal(res.headers.get('content-type'), 'application/json');
  assert.equal(res.headers.get('set-cookie'), null);
  assert.deepEqual(await res.json(), { features: [] });
});

test('POST forwards the form body and content type', async () => {
  let seen;
  globalThis.fetch = async (url, init) => {
    seen = { body: new TextDecoder().decode(init.body), type: init.headers['Content-Type'], method: init.method };
    return new Response('{}', { status: 200 });
  };
  const form = new URLSearchParams({ geometry: '{"rings":[]}', f: 'json' });
  await handleProxy(proxied('https://www.agr.gc.ca/imagery-images/rest/services/x/ImageServer/computeHistograms', { method: 'POST', body: form }));
  assert.equal(seen.method, 'POST');
  assert.equal(seen.body, form.toString());
  assert.match(seen.type, /application\/x-www-form-urlencoded/);
});

test('upstream errors keep their status and gain CORS headers', async () => {
  globalThis.fetch = async () => new Response('<html>Impossible d’accéder</html>', { status: 500, headers: { 'content-type': 'text/html' } });
  const res = await handleProxy(proxied(CADASTRE));
  assert.equal(res.status, 500);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
});

test('blocked host, bad method, unreachable host, redirect, preflight', async () => {
  let called = false;
  globalThis.fetch = async () => { called = true; throw new TypeError('fetch failed'); };
  const blocked = await handleProxy(proxied('https://example.com/'));
  assert.equal(blocked.status, 403);
  assert.equal(blocked.headers.get('access-control-allow-origin'), '*');
  assert.match((await blocked.json()).error.message, /host not allowed/);
  assert.equal(called, false);
  assert.equal((await handleProxy(proxied(CADASTRE, { method: 'DELETE' }))).status, 405);
  assert.equal((await handleProxy(proxied(CADASTRE))).status, 502);
  globalThis.fetch = async () => new Response(null, { status: 302, headers: { location: 'https://evil.com/' } });
  assert.equal((await handleProxy(proxied(CADASTRE))).status, 502);
  const pre = await handleProxy(proxied(CADASTRE, { method: 'OPTIONS' }));
  assert.equal(pre.status, 204);
  assert.match(pre.headers.get('access-control-allow-methods'), /POST/);
});

test('in Node (no Vite env) the app calls services directly', () => {
  assert.equal(apiUrl(CADASTRE), CADASTRE);
});
