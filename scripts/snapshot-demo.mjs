/*
 * npm run snapshot [-- "6 440 843" …]
 *
 * Runs the full SweetLens pipeline (cadastre → municipality → flood → crops) for the demo lots
 * in src/config.js and saves, per lot, public/demo/<lot digits>.json with:
 *   results    – what each step returned (what the app shows when it falls back)
 *   responses  – every API response received, in order: stage, method, URL, request, status, time, body
 * A lot whose run is incomplete (step failed, flood unavailable) is NOT written, so an older good
 * snapshot is never replaced by a broken one. Exit code 1 if any lot failed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEMO_LOTS, DEMO_BACKUP_LOTS, demoSnapshotFile } from '../src/config.js';
import { fetchLotByNumber } from '../src/api/cadastre.js';
import { fetchMunicipality } from '../src/api/municipality.js';
import { lookupFlood } from '../src/api/floodLookup.js';
import { analyseCropland } from '../src/api/cropInventory.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'public', 'demo');
const say = (...a) => process.stdout.write(a.join(' ') + '\n');

// Silence the API modules' debug logging; keep our own output
console.log = console.info = console.table = console.warn = () => {};

// ---- fetch: local /data/ files from public/, everything else recorded ----
const realFetch = globalThis.fetch;
let stage = null;
let responses = [];
const REQUEST_MAX = 4000; // request bodies carry the lot geometry: keep a readable prefix only

const requestText = (body) => (body == null ? null : String(body));
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.startsWith('/data/')) return new Response(fs.readFileSync(path.join(root, 'public', u)));
  const started = Date.now();
  const method = opts.method ?? 'GET';
  const req = requestText(opts.body);
  const entry = {
    stage,
    method,
    url: u,
    request: req && req.length > REQUEST_MAX ? `${req.slice(0, REQUEST_MAX)}… (${req.length} chars)` : req,
  };
  try {
    const res = await realFetch(url, opts);
    const text = await res.clone().text();
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
    responses.push({ ...entry, status: res.status, ms: Date.now() - started, body });
    return res;
  } catch (err) {
    responses.push({ ...entry, status: null, ms: Date.now() - started, error: err.message });
    throw err;
  }
};

async function step(name, fn) {
  stage = name;
  const t = Date.now();
  try {
    const value = await fn();
    return { value, ms: Date.now() - t };
  } catch (err) {
    return { error: err.message, ms: Date.now() - t };
  }
}

async function snapshot(lotNumber, expectedPlace) {
  responses = [];
  const problems = [];
  const lot = await step('lot', () => fetchLotByNumber(lotNumber));
  if (!lot.value) {
    return { lotNumber, problems: [lot.error ?? 'lot not found'] };
  }
  const geo = lot.value.geojson;
  const municipality = await step('municipality', () => fetchMunicipality(geo));
  const flood = await step('flood', () => lookupFlood(geo));
  const crop = await step('crop', () => analyseCropland(geo, flood.value?.floodedGeojson ?? null));

  if (!municipality.value) problems.push(`municipality: ${municipality.error ?? 'none found'}`);
  if (!flood.value || flood.value.status === 'unavailable') problems.push('flood: no source answered');
  if (flood.value?.contextError) problems.push(`flood context: ${flood.value.contextError}`);
  if (!crop.value) problems.push(`crop: ${crop.error}`);
  const place = municipality.value?.name;
  const warnings = [];
  if (place && expectedPlace && place !== expectedPlace) {
    warnings.push(`config says "${expectedPlace}", municipality service says "${place}"`);
  }

  return {
    lotNumber,
    problems,
    warnings,
    times: { lot: lot.ms, municipality: municipality.ms, flood: flood.ms, crop: crop.ms },
    file: {
      lotNumber,
      savedAt: new Date().toISOString(),
      note: 'Written by `npm run snapshot`. Used by the app only for demo lots, when a live step fails or takes > 8 s.',
      results: { lot: lot.value, municipality: municipality.value, flood: flood.value, crop: crop.value },
      responses,
    },
  };
}

const args = process.argv.slice(2);
const lots = args.length
  ? args.map((n) => ({ number: n }))
  : [...DEMO_LOTS, ...DEMO_BACKUP_LOTS];

fs.mkdirSync(outDir, { recursive: true });
let failed = 0;
for (const { number, place } of lots) {
  say(`\n${number}${place ? ` (${place})` : ''}`);
  const r = await snapshot(number, place);
  if (r.problems.length) {
    failed++;
    say('  NOT saved –', r.problems.join('; '));
    continue;
  }
  const file = path.join(outDir, demoSnapshotFile(number));
  fs.writeFileSync(file, JSON.stringify(r.file));
  const { lot, municipality, flood, crop } = r.file.results;
  say(`  saved ${path.relative(root, file)} (${(fs.statSync(file).size / 1024).toFixed(0)} KB, ${r.file.responses.length} API responses)`);
  say(`  ${municipality.name} (${municipality.mrc}) · ${lot.areaHa.toFixed(2)} ha · flood: ${flood.mappingLabel}, ${(flood.floodedHa ?? 0).toFixed(2)} ha via ${flood.sourceLabel ?? flood.source}`);
  say(`  crops ${crop.year}: cultivated ${crop.cultivatedHa.toFixed(2)} ha, exposed ${crop.exposedHa.toFixed(2)} ha`);
  say(`  step times (ms): ${Object.entries(r.times).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  for (const w of r.warnings) say('  WARNING:', w);
}
say(failed ? `\n${failed} lot(s) not saved.` : '\nAll snapshots saved.');
process.exit(failed ? 1 : 0);
