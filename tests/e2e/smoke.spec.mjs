/*
 * Smoke test for any deployment: npm run test:e2e  (base URL via E2E_BASE_URL, see playwright.config.mjs)
 *
 * 1. Every government service is readable from this page's origin (no proxy: CORS must allow it).
 * 2. Each demo lot: open it from the Locate screen, wait for the full assessment, record the numbers,
 *    refresh on Assess and on Report (same numbers must come back).
 * Any console error, page error, HTTP 404 or request through /api/proxy fails the test.
 * Results go to e2e-results/<host-port>.json for scripts/compare-e2e.mjs.
 */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import {
  DEMO_LOTS,
  ADDRESS_GEOCODER_URL,
  CADASTRE_LOTS_LAYER_URL,
  MUNICIPALITY_LAYER_URL,
  FLOOD_REGULATORY_LAYER_URL,
  FLOOD_LEGACY_LAYER_URL,
  CROP_INVENTORY_SERVICES,
} from '../../src/config.js';

const results = { baseURL: null, runAt: new Date().toISOString(), services: [], lots: {} };

function watchProblems(page) {
  const problems = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(`console error: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  page.on('response', (r) => r.status() === 404 && problems.push(`404: ${r.url()}`));
  // GitHub Pages has no proxy: any call through one would work here and fail there
  page.on('request', (r) => new URL(r.url()).pathname.includes('/api/proxy') && problems.push(`proxied request: ${r.url()}`));
  return problems;
}

test.afterAll(async ({}, testInfo) => {
  const base = new URL(testInfo.project.use.baseURL);
  results.baseURL = base.href;
  fs.mkdirSync('e2e-results', { recursive: true });
  const file = `e2e-results/${base.host.replace(/[^a-z0-9]+/gi, '-')}.json`;
  fs.writeFileSync(file, JSON.stringify(results, null, 2));
  console.log(`results → ${file}`);
});

test('every API answers the browser directly (CORS) from this origin', async ({ page }) => {
  const problems = watchProblems(page);
  await page.goto('#/locate');
  const tinyLot = JSON.stringify({
    rings: [[[-73.1, 46.16], [-73.099, 46.16], [-73.099, 46.161], [-73.1, 46.161], [-73.1, 46.16]]],
    spatialReference: { wkid: 4326 },
  });
  const calls = [
    { name: 'Address geocoder', method: 'GET', url: `${ADDRESS_GEOCODER_URL}/findAddressCandidates?SingleLine=Baie-du-Febvre&maxLocations=1&outSR=4326&f=json` },
    { name: 'Cadastre lots', method: 'GET', url: `${CADASTRE_LOTS_LAYER_URL}/query?where=1%3D0&outFields=NO_LOT&f=geojson` },
    { name: 'Municipalities', method: 'GET', url: `${MUNICIPALITY_LAYER_URL}/query?where=1%3D0&outFields=MUS_NM_MUN&f=json` },
    { name: 'Flood map (new generation)', method: 'POST', url: `${FLOOD_REGULATORY_LAYER_URL}/query`, body: { where: '1=0', f: 'geojson' } },
    { name: 'Flood map (legacy)', method: 'POST', url: `${FLOOD_LEGACY_LAYER_URL}/query`, body: { where: '1=0', f: 'geojson' } },
    ...CROP_INVENTORY_SERVICES.map((s) => ({
      name: `Crop inventory ${s.year}`,
      method: 'POST',
      url: `${s.url}/computeHistograms`,
      body: { geometry: tinyLot, geometryType: 'esriGeometryPolygon', renderingRule: '{"rasterFunction":"annual_crop_inventory"}', f: 'json' },
    })),
  ];
  const outcome = await page.evaluate(async (calls) => {
    const out = [];
    for (const c of calls) {
      const t = performance.now();
      try {
        const init = c.method === 'POST' ? { method: 'POST', body: new URLSearchParams(c.body) } : {};
        const res = await fetch(c.url, init);
        const text = await res.text(); // only possible if CORS allowed the response
        let serviceError = null;
        try {
          serviceError = JSON.parse(text).error?.message ?? null;
        } catch {
          serviceError = 'non-JSON answer';
        }
        out.push({ name: c.name, host: new URL(c.url).host, cors: 'ok', status: res.status, serviceError, ms: Math.round(performance.now() - t) });
      } catch (err) {
        out.push({ name: c.name, host: new URL(c.url).host, cors: 'BLOCKED', error: err.message, ms: Math.round(performance.now() - t) });
      }
    }
    return out;
  }, calls);
  results.services = outcome;
  console.table(outcome.map(({ name, cors, status, serviceError, ms }) => ({ name, cors, status, serviceError, ms })));
  expect(outcome.filter((o) => o.cors !== 'ok'), 'services the browser may not read (CORS)').toEqual([]);
  expect(problems).toEqual([]);
});

// ---------- per demo lot ----------

async function waitForAssess(page) {
  await expect(page.locator('.assess-view')).toBeVisible();
  await expect(page.locator('.assess-view .spinner')).toHaveCount(0);
  await expect(page.getByTestId('metric-total-area')).toHaveAttribute('data-value', /.+/);
}

async function readAssess(page) {
  const value = (id) => page.getByTestId(id).getAttribute('data-value');
  const num = (v) => (v == null ? null : /^-?[\d.]+(e-?\d+)?$/i.test(v) ? Math.round(Number(v) * 1000) / 1000 : v);
  const byClass = {};
  for (const row of await page.getByTestId('flood-class').all()) {
    byClass[await row.getAttribute('data-class')] = num(await row.getAttribute('data-value'));
  }
  const badge = page.locator('.assess-view .cached-badge');
  return {
    title: (await page.locator('.assess-view .page-title').textContent()).trim(),
    lotAreaHa: num(await value('metric-total-area')),
    floodedHa: num(await value('metric-flooded')),
    floodedByClass: byClass,
    cultivatedHa: num(await value('metric-cultivated')),
    exposedHa: num(await value('metric-exposed')),
    floodMapping: (await page.getByTestId('flood-mapping').textContent()).trim(),
    floodSource: (await page.getByTestId('flood-source').count()) ? (await page.getByTestId('flood-source').textContent()).replace('Source: ', '').trim() : null,
    floodMapDate: (await page.getByTestId('flood-map-date').count()) ? (await page.getByTestId('flood-map-date').textContent()).trim() : null,
    mapAgeNote: (await page.locator('.assess-view [data-testid=map-age-note]').count()) ? (await page.locator('.assess-view [data-testid=map-age-note]').textContent()).trim() : null,
    cropYear: num(await page.getByTestId('top-crops').getAttribute('data-value')),
    cachedData: (await badge.count()) ? (await badge.textContent()).trim() : null,
  };
}

async function readReport(page) {
  await expect(page.locator('.report-view')).toBeVisible();
  await expect(page.locator('.report-view .spinner')).toHaveCount(0);
  const findings = {};
  for (const row of await page.getByTestId('finding').all()) {
    findings[await row.getAttribute('data-label')] = (await row.locator('td').textContent()).trim();
  }
  return findings;
}

for (const demo of DEMO_LOTS) {
  test(`demo lot ${demo.number} (${demo.place}): assessment, refresh on Assess and Report`, async ({ page }) => {
    const problems = watchProblems(page);
    await page.goto('#/locate');
    await page.locator('.demo-btn', { hasText: demo.number }).click();
    await waitForAssess(page);
    expect(page.url()).toContain(`#/assess?lot=${demo.number.replace(/\s/g, '')}`);
    const assess = await readAssess(page);
    expect(assess.title).toContain(demo.number);

    await page.reload();
    await waitForAssess(page);
    const assessAfterRefresh = await readAssess(page);
    expect(assessAfterRefresh, 'Assess after refresh').toEqual(assess);

    await page.getByRole('button', { name: 'Review Assessment' }).click();
    const report = await readReport(page);
    expect(page.url()).toContain('#/report?lot=');
    await page.reload();
    const reportAfterRefresh = await readReport(page);
    expect(reportAfterRefresh, 'Report after refresh').toEqual(report);

    results.lots[demo.number] = {
      place: demo.place,
      ...assess,
      reportTotalArea: report['Total Property Area'],
      reportFloodMapDate: report['Flood map date'] ?? null,
      reportFloodSource: report['Flood data source'] ?? null,
    };
    expect(problems, problems.join('\n')).toEqual([]);
  });
}
