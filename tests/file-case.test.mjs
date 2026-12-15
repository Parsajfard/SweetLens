// macOS is case-insensitive, GitHub's Linux runners and Pages are not: an import or asset path
// whose case differs from the file on disk works locally and breaks in production.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FLOOD_TILES_URL, FLOOD_CONTEXT_TILES_URL, DEMO_LOTS, DEMO_BACKUP_LOTS, demoSnapshotUrl } from '../src/config.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** True if `abs` exists with exactly this case in every path segment. */
function existsExactCase(abs) {
  const rel = path.relative(root, abs);
  let dir = root;
  for (const part of rel.split(path.sep)) {
    if (!fs.existsSync(dir) || !fs.readdirSync(dir).includes(part)) return false;
    dir = path.join(dir, part);
  }
  return true;
}

function sourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return sourceFiles(p);
    return /\.(m?js|jsx)$/.test(e.name) ? [p] : [];
  });
}

const IMPORT_RE = /(?:import\s[^'"]*?from\s*|import\s*\(\s*|^\s*import\s*)['"](\.{1,2}\/[^'"]+)['"]/gm;

test('every relative import matches the file name case exactly', () => {
  const files = ['src', 'api', 'scripts', 'tests'].flatMap((d) => sourceFiles(path.join(root, d)));
  files.push(path.join(root, 'vite.config.js'));
  const bad = [];
  let count = 0;
  for (const file of files) {
    for (const [, spec] of fs.readFileSync(file, 'utf8').matchAll(IMPORT_RE)) {
      count++;
      const target = path.resolve(path.dirname(file), spec);
      if (!existsExactCase(target)) bad.push(`${path.relative(root, file)} → ${spec}`);
    }
  }
  assert.ok(count > 50, `only ${count} imports found – regex broken?`);
  assert.deepEqual(bad, []);
});

test('public files the app loads exist with exact case', () => {
  const urls = [
    // every tile the indexes list (the app only requests tiles listed in an index)
    ...[FLOOD_TILES_URL, FLOOD_CONTEXT_TILES_URL].flatMap((base) => {
      const index = JSON.parse(fs.readFileSync(path.join(root, 'public', base, 'index.json'), 'utf8'));
      return [`${base}index.json`, ...Object.keys(index.tiles).map((k) => `${base}${k}.geojson`)];
    }),
    '/sweetlens-logo-dark.png', // AppHeader.jsx and the favicon in index.html
    ...[...DEMO_LOTS, ...DEMO_BACKUP_LOTS].map((d) => demoSnapshotUrl(d.number)),
  ];
  const missing = urls.filter((u) => !existsExactCase(path.join(root, 'public', u.replace(/^\//, ''))));
  assert.deepEqual(missing, []);
  const header = fs.readFileSync(path.join(root, 'src/components/layout/AppHeader.jsx'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(header, /BASE_URL\}sweetlens-logo-dark\.png/);
  assert.match(html, /href="\/sweetlens-logo-dark\.png"/); // Vite prefixes the base (dev and build)
});

test('all service URLs in config use https', async () => {
  const config = await import('../src/config.js');
  const urls = JSON.stringify(config).match(/[a-z]+:\/\/[^"]+/gi) ?? [];
  assert.ok(urls.length >= 8);
  assert.deepEqual(urls.filter((u) => !u.startsWith('https://')), []);
});
