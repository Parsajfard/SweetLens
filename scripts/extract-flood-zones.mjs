// Build the local flood tiles, province-wide, from the BDZI GeoPackage:
//   public/data/flood-tiles/<x>_<y>.geojson          – ZOI_s flood-zone polygons (all active ones)
//   public/data/flood-tiles/index.json               – which tiles exist, their bounding boxes, metadata
//   public/data/flood-context-tiles/<x>_<y>.geojson  – status layers: map sheets (Carto_ZI_S, in force),
//                                                      high-water lines (ZOI_l), flood elevations (CO_CRUE_p)
//   public/data/flood-context-tiles/index.json
// Cell <x>_<y> covers lng [x·0.25, (x+1)·0.25), lat [y·0.25, (y+1)·0.25), WGS84 (EPSG:4326).
// ARCH_* (archived) and *_Simplify (duplicate) layers are ignored.
//
// Polygons and lines are CLIPPED at cell edges, each piece keeping its OBJECTID: copying a whole
// polygon into every cell it touches would nearly triple the data (the St Lawrence polygons are
// up to 29 MB each and span up to 12 cells). The app unions pieces, so areas are unchanged.
// Map sheets are small rectangles: they are copied whole into each cell they touch.
//
// Usage:  node scripts/extract-flood-zones.mjs [path/to/file.gpkg]
//         (default: data-raw/zones-inondables.gpkg)
// Needs:  the sqlite3 command-line tool (preinstalled on macOS). No GDAL required.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { area, bboxClip, bboxPolygon, booleanIntersects, bbox as turfBbox, featureCollection, intersect, simplify, truncate } from '@turf/turf';
import { FLOOD_TILE_DEG } from '../src/config.js';

const GPKG = process.argv[2] || 'data-raw/zones-inondables.gpkg';
const ZONES_DIR = 'public/data/flood-tiles';
const CONTEXT_DIR = 'public/data/flood-context-tiles';
const OLD_FILES = ['public/data/flood-zones-demo.geojson', 'public/data/flood-context.geojson'];
const TABLE = 'ZOI_s';
const SIMPLIFY_M = 1; // ground metres, polygons
const LINE_SIMPLIFY_M = 5; // high-water lines: only used for "within 100 m"
const CELL = FLOOD_TILE_DEG;

// Every ZOI_s class is kept; the app groups them (see src/analysis/floodClasses.js).
const KEEP_FIELDS = ['OBJECTID', 'Description', 'No_rapport', 'Nm_rapport', 'Date_rapport', 'Version'];

if (!fs.existsSync(GPKG)) {
  console.error(`File not found: ${GPKG}`);
  process.exit(1);
}
const sql = (query) =>
  JSON.parse(execFileSync('sqlite3', ['-readonly', '-json', GPKG, query], { maxBuffer: 2e9 }).toString() || '[]');

// --- Inspect -----------------------------------------------------------------
const [geomCol] = sql(`select column_name, srs_id from gpkg_geometry_columns where table_name = '${TABLE}'`);
if (!geomCol) throw new Error(`No ${TABLE} table in ${GPKG}`);
if (geomCol.srs_id !== 3857) throw new Error(`Expected EPSG:3857, got ${geomCol.srs_id}`);
const fields = sql(`select name from pragma_table_info('${TABLE}')`).map((f) => f.name);
const present = KEEP_FIELDS.filter((f) => fields.includes(f));
console.log(`${TABLE} by state:`, sql(`select Etat, count(*) n from ${TABLE} group by 1`));

// --- Coordinates: EPSG:3857 -> 4326 -------------------------------------------
const R = 6378137;
const toWgs84 = ([x, y]) => [((x / R) * 180) / Math.PI, ((2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * 180) / Math.PI];
const latOfY = (y) => toWgs84([0, y])[1];
const mapCoords = (g, fn) => {
  const walk = (c) => (typeof c[0] === 'number' ? fn(c) : c.map(walk));
  return { type: g.type, coordinates: walk(g.coordinates) };
};

// --- GeoPackage geometry blob = GP header + (ISO or EWKB-flagged) WKB, native coordinates ----
function parseGpkgGeometry(buf) {
  if (buf[0] !== 0x47 || buf[1] !== 0x50) throw new Error('not a GeoPackage geometry');
  let o = 8 + [0, 32, 48, 48, 64][(buf[3] >> 1) & 7];
  const read = () => {
    const le = buf[o] === 1;
    o += 1;
    const u32 = () => { const v = le ? buf.readUInt32LE(o) : buf.readUInt32BE(o); o += 4; return v; };
    const f64 = () => { const v = le ? buf.readDoubleLE(o) : buf.readDoubleBE(o); o += 8; return v; };
    let type = u32();
    const ewkbExtra = ((type & 0x80000000) !== 0 ? 1 : 0) + ((type & 0x40000000) !== 0 ? 1 : 0);
    type &= 0x0fffffff;
    const extra = ([0, 1, 1, 2][Math.floor(type / 1000)] ?? 0) + ewkbExtra; // Z/M values, skipped
    type %= 1000;
    const pt = () => { const x = f64(), y = f64(); for (let k = 0; k < extra; k++) f64(); return [x, y]; };
    const ring = () => { const pts = []; for (let i = 0, n = u32(); i < n; i++) pts.push(pt()); return pts; };
    if (type === 1) return { type: 'Point', coordinates: pt() };
    if (type === 2) return { type: 'LineString', coordinates: ring() };
    if (type === 3) { const rings = []; for (let i = 0, n = u32(); i < n; i++) rings.push(ring()); return { type: 'Polygon', coordinates: rings }; }
    if (type === 5 || type === 6) {
      const parts = [];
      for (let i = 0, n = u32(); i < n; i++) parts.push(read().coordinates);
      return { type: type === 5 ? 'MultiLineString' : 'MultiPolygon', coordinates: parts };
    }
    throw new Error(`unsupported WKB geometry type ${type}`);
  };
  return read();
}

/** Douglas–Peucker in EPSG:3857 (conformal, so isotropic), tolerance in ground metres, then to WGS84 */
function simplifyToWgs84(nativeGeom, groundMetres) {
  let g = nativeGeom;
  if (groundMetres > 0 && g.type !== 'Point') {
    const [, y0, , y1] = turfBbox(nativeGeom);
    const scale = 1 / Math.cos((latOfY((y0 + y1) / 2) * Math.PI) / 180); // 3857 units per ground metre
    try {
      g = simplify({ type: 'Feature', properties: {}, geometry: nativeGeom }, { tolerance: groundMetres * scale }).geometry;
    } catch (err) {
      console.warn(`  simplify failed, kept as is: ${err.message}`);
    }
  }
  return dropShortRings(truncate(mapCoords(g, toWgs84), { precision: 6, coordinates: 2 }));
}
function dropShortRings(g) {
  if (g.type === 'Polygon') g.coordinates = g.coordinates.filter((r) => r.length >= 4);
  if (g.type === 'MultiPolygon') g.coordinates = g.coordinates.map((p) => p.filter((r) => r.length >= 4)).filter((p) => p.length && p[0].length >= 4);
  return g;
}
const isEmpty = (g) => !g || !g.coordinates.length;

// --- Grid --------------------------------------------------------------------
const cellKey = (x, y) => `${x}_${y}`;
const cellBbox = (x, y) => [x * CELL, y * CELL, (x + 1) * CELL, (y + 1) * CELL];
function cellsOf(bbox) {
  const out = [];
  for (let x = Math.floor(bbox[0] / CELL); x <= Math.floor(bbox[2] / CELL); x++)
    for (let y = Math.floor(bbox[1] / CELL); y <= Math.floor(bbox[3] / CELL); y++) out.push([x, y]);
  return out;
}
/** Polygon → its piece in one cell (fast box clip, then cleaned by an exact polygon intersection) */
function clipPolygon(feature, x, y) {
  const box = cellBbox(x, y);
  const rough = bboxClip(feature, box);
  dropShortRings(rough.geometry);
  if (isEmpty(rough.geometry)) return null;
  try {
    const clean = intersect(featureCollection([rough, bboxPolygon(box)]));
    return clean ? { type: 'Feature', properties: feature.properties, geometry: clean.geometry } : null;
  } catch {
    return rough;
  }
}
function clipLine(feature, x, y) {
  const g = bboxClip(feature, cellBbox(x, y)).geometry;
  if (g.type === 'MultiLineString') g.coordinates = g.coordinates.filter((l) => l.length >= 2);
  const ok = g.type === 'LineString' ? g.coordinates.length >= 2 : g.coordinates.length >= 1;
  return ok ? { type: 'Feature', properties: feature.properties, geometry: g } : null;
}

/** Tile writer: features are kept as JSON strings (compact) until written */
function tileSet(dir) {
  const tiles = new Map();
  return {
    tiles,
    add(x, y, feature) {
      const k = cellKey(x, y);
      if (!tiles.has(k)) tiles.set(k, { features: [], bbox: [Infinity, Infinity, -Infinity, -Infinity] });
      const t = tiles.get(k);
      const b = turfBbox(feature);
      t.bbox = [Math.min(t.bbox[0], b[0]), Math.min(t.bbox[1], b[1]), Math.max(t.bbox[2], b[2]), Math.max(t.bbox[3], b[3])];
      t.features.push(JSON.stringify(feature));
    },
    write(metadata) {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(dir, { recursive: true });
      const index = { cellDeg: CELL, naming: '<x>_<y>.geojson covers lng [x, x+1)·cellDeg, lat [y, y+1)·cellDeg', metadata, tiles: {} };
      for (const [k, t] of [...tiles].sort(([a], [b]) => a.localeCompare(b))) {
        const text = `{"type":"FeatureCollection","features":[${t.features.join(',')}]}`;
        fs.writeFileSync(path.join(dir, `${k}.geojson`), text);
        index.tiles[k] = { bbox: t.bbox.map((v) => +v.toFixed(6)), features: t.features.length, bytes: Buffer.byteLength(text) };
      }
      fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify(index));
      return index;
    },
  };
}

// --- Dates the file itself can confirm (no publication date exists in the BDZI) ----
const [{ last_change: layerWritten } = {}] = sql(`select last_change from gpkg_contents where table_name = '${TABLE}'`);
const fileDate = layerWritten ? layerWritten.slice(0, 10) : null;
const versions = sql(`select distinct Version v from ${TABLE} where Version is not null`).map((r) => r.v);
const dataVersion = versions.length === 1 ? versions[0] : null;
const extracted = new Date().toISOString().slice(0, 10);

// --- ZOI_s polygons ----------------------------------------------------------------
const zones = tileSet(ZONES_DIR);
const ids = sql(`select OBJECTID id from ${TABLE} order by OBJECTID`).map((r) => r.id);
let rawM2 = 0, simpleM2 = 0, pieceM2 = 0, rawVertices = 0, outVertices = 0, unreadable = 0;
let worst = { pct: 0 }, worstHa = { ha: 0 };
const clipGaps = []; // polygons whose pieces don't add up to the whole (> 0.1 ha)
const countVertices = (g) => {
  let n = 0;
  const walk = (c) => (typeof c[0] === 'number' ? n++ : c.forEach(walk));
  walk(g.coordinates);
  return n;
};
const t0 = Date.now();
for (const [i, id] of ids.entries()) {
  const [row] = sql(`select ${present.map((f) => `"${f}"`).join(', ')}, hex("${geomCol.column_name}") hex from ${TABLE} where OBJECTID = ${id}`);
  let native;
  try {
    native = parseGpkgGeometry(Buffer.from(row.hex, 'hex'));
  } catch (err) {
    unreadable++;
    console.warn(`Skipping OBJECTID ${id}: ${err.message}`);
    continue;
  }
  const properties = Object.fromEntries(present.map((f) => [f, typeof row[f] === 'string' ? row[f].trim() : row[f] ?? null]));
  const rawGeom = mapCoords(native, toWgs84);
  const geometry = simplifyToWgs84(native, SIMPLIFY_M);
  const a0 = area(rawGeom), a1 = area(geometry);
  rawM2 += a0;
  simpleM2 += a1;
  rawVertices += countVertices(rawGeom);
  outVertices += countVertices(geometry);
  const pct = a0 > 0 ? ((a1 - a0) / a0) * 100 : 0;
  if (Math.abs(pct) > Math.abs(worst.pct)) worst = { id, pct, ha: (a1 - a0) / 1e4 };
  if (Math.abs(a1 - a0) / 1e4 > Math.abs(worstHa.ha)) worstHa = { id, pct, ha: (a1 - a0) / 1e4 };

  const feature = { type: 'Feature', properties, geometry };
  const cells = cellsOf(turfBbox(feature));
  let piecesM2 = 0;
  for (const [x, y] of cells) {
    const piece = cells.length === 1 ? feature : clipPolygon(feature, x, y);
    if (!piece) continue;
    piecesM2 += area(piece);
    zones.add(x, y, piece);
  }
  pieceM2 += piecesM2;
  if (Math.abs(piecesM2 - a1) > 1000) {
    clipGaps.push({ id, cells: cells.length, wholeHa: +(a1 / 1e4).toFixed(2), piecesHa: +(piecesM2 / 1e4).toFixed(2) });
  }
  if (i % 100 === 0) console.log(`  ${i}/${ids.length} polygons, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
const fmtHa = (m2) => (m2 / 1e4).toFixed(1);
const simplifyReport = {
  rawHa: +fmtHa(rawM2),
  simplifiedHa: +fmtHa(simpleM2),
  changePct: +(((simpleM2 - rawM2) / rawM2) * 100).toFixed(4),
  afterClippingHa: +fmtHa(pieceM2),
  vertices: [rawVertices, outVertices],
};
const zonesIndex = zones.write({
  source: `BDZI (Base de données des zones à risque d'inondation), table ${TABLE}, all ${ids.length - unreadable} active polygons`,
  file: path.basename(GPKG),
  versions,
  dataVersion,
  fileDate,
  fileDateSource: `gpkg_contents.last_change of ${TABLE} (${layerWritten ?? 'missing'})`,
  crs: 'EPSG:4326',
  simplify: `Douglas–Peucker, ${SIMPLIFY_M} m on the ground (in EPSG:3857), 6 decimals`,
  area: simplifyReport,
  pieces: 'polygons are clipped at cell edges; pieces keep their OBJECTID',
  extracted,
});
console.log(`\nZOI_s: ${ids.length - unreadable} polygons → ${Object.keys(zonesIndex.tiles).length} tiles (unreadable: ${unreadable}), ${((Date.now() - t0) / 1000).toFixed(0)} s`);
console.log(`  vertices ${rawVertices} → ${outVertices}`);
console.log(`  area raw ${simplifyReport.rawHa} ha → simplified ${simplifyReport.simplifiedHa} ha (${simplifyReport.changePct} %)` +
  `; after clipping into tiles ${simplifyReport.afterClippingHa} ha`);
console.log(`  largest relative change, one polygon: OBJECTID ${worst.id}, ${worst.pct?.toFixed(3)} % (${worst.ha?.toFixed(3)} ha)`);
console.log(`  polygons whose tile pieces differ from the whole by > 0.1 ha: ${clipGaps.length}`, clipGaps);
console.log(`  largest absolute change, one polygon: OBJECTID ${worstHa.id}, ${worstHa.ha?.toFixed(3)} ha (${worstHa.pct?.toFixed(4)} %)`);

// --- Status layers (province-wide) ------------------------------------------------
function readTable(table, columns, where = '1=1') {
  const tids = sql(`select OBJECTID id from "${table}" where ${where} order by OBJECTID`).map((r) => r.id);
  const out = [];
  for (let i = 0; i < tids.length; i += 50) {
    const rows = sql(`select ${columns.map((c) => `"${c}"`).join(', ')}, hex(Shape) as hex
      from "${table}" where OBJECTID in (${tids.slice(i, i + 50).join(',')})`);
    for (const { hex, ...props } of rows) {
      try {
        out.push({ properties: props, native: parseGpkgGeometry(Buffer.from(hex, 'hex')) });
      } catch (err) {
        console.warn(`Skipping ${table} ${props.OBJECTID}: ${err.message}`);
      }
    }
  }
  return out;
}
const context = tileSet(CONTEXT_DIR);
const counts = { sheet: 0, line: 0, elevation: 0 };

// Map sheets still in force. url: the official PDF (old http links redirect to https)
for (const f of readTable('Carto_ZI_S', ['OBJECTID', 'No_Carte', 'Nom_Carte', 'NO_RAPPORT', 'ECHELLE', 'ETAT', 'Hyperlien'],
  "ETAT in ('actif', 'partiellement remplacé')")) {
  const { Hyperlien, ...p } = f.properties;
  const sheet = {
    type: 'Feature',
    properties: { layer: 'sheet', ...p, url: (Hyperlien || '').trim().replace(/^http:/, 'https:') || null },
    geometry: simplifyToWgs84(f.native, 10),
  };
  counts.sheet++;
  for (const [x, y] of cellsOf(turfBbox(sheet))) {
    if (booleanIntersects(sheet, bboxPolygon(cellBbox(x, y)))) context.add(x, y, sheet);
  }
}
for (const f of readTable('ZOI_l', ['OBJECTID', 'Description', 'No_rapport', 'Nm_rapport'])) {
  const line = { type: 'Feature', properties: { layer: 'line', ...f.properties }, geometry: simplifyToWgs84(f.native, LINE_SIMPLIFY_M) };
  counts.line++;
  const cells = cellsOf(turfBbox(line));
  for (const [x, y] of cells) {
    const piece = cells.length === 1 ? line : clipLine(line, x, y);
    if (piece) context.add(x, y, piece);
  }
}
for (const f of readTable('CO_CRUE_p', ['OBJECTID', 'No_rapport', 'Cote_2_ans', 'Cote_20_ans', 'Cote_100_ans'])) {
  const point = { type: 'Feature', properties: { layer: 'elevation', ...f.properties }, geometry: simplifyToWgs84(f.native, 0) };
  counts.elevation++;
  const [[x, y]] = cellsOf(turfBbox(point));
  context.add(x, y, point);
}
// Reports that have digitized polygons: a sheet from one of these is not "PDF only"
const digitizedReports = sql(`select distinct trim(No_rapport) r from ${TABLE} where trim(coalesce(No_rapport, '')) <> ''`).map((r) => r.r);
const contextIndex = context.write({
  source: `BDZI layers Carto_ZI_S (in force), ZOI_l, CO_CRUE_p from ${path.basename(GPKG)}`,
  versions,
  dataVersion,
  fileDate,
  counts,
  digitizedReports,
  pieces: 'lines are clipped at cell edges (count them by OBJECTID); sheets are copied whole into each cell they touch',
  extracted,
});
console.log(`\nContext: ${counts.sheet} sheets, ${counts.line} lines, ${counts.elevation} elevation points, ` +
  `${digitizedReports.length} digitized reports → ${Object.keys(contextIndex.tiles).length} tiles`);

for (const f of OLD_FILES) if (fs.existsSync(f)) { fs.rmSync(f); console.log(`Removed ${f} (replaced by tiles)`); }

// --- Sizes -----------------------------------------------------------------------
for (const [name, index] of [['flood-tiles', zonesIndex], ['flood-context-tiles', contextIndex]]) {
  const sizes = Object.entries(index.tiles).map(([k, t]) => [k, t.bytes]).sort((a, b) => b[1] - a[1]);
  const total = sizes.reduce((s, [, b]) => s + b, 0);
  console.log(`${name}: ${sizes.length} tiles, total ${(total / 1e6).toFixed(1)} MB, largest ${sizes[0][0]} ${(sizes[0][1] / 1e6).toFixed(2)} MB` +
    `, over 5 MB: ${sizes.filter(([, b]) => b > 5e6).length}`);
}
