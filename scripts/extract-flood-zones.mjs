// Build the local flood files from the BDZI GeoPackage:
//   public/data/flood-zones-demo.geojson  – ZOI_s flood-zone polygons, demo region only
//                                           (WGS84, lightly simplified, < 5 MB)
//   public/data/flood-context.geojson     – province-wide lookup layers for lots with no polygon:
//                                           map sheets (Carto_ZI_S), high-water lines (ZOI_l),
//                                           flood-elevation points (CO_CRUE_p)
// ARCH_* (archived) and *_Simplify (duplicate) layers are ignored.
//
// Usage:  node scripts/extract-flood-zones.mjs [path/to/file.gpkg]
//         (default: data-raw/zones-inondables.gpkg)
// Needs:  the sqlite3 command-line tool (preinstalled on macOS). No GDAL required.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { area, bbox as turfBbox, bboxClip, featureCollection, simplify, truncate } from '@turf/turf';
import { FLOOD_LOCAL_DEMO_BBOX } from '../src/config.js';

const GPKG = process.argv[2] || 'data-raw/zones-inondables.gpkg';
const OUT = 'public/data/flood-zones-demo.geojson';
const CONTEXT_OUT = 'public/data/flood-context.geojson';
const TABLE = 'ZOI_s'; // flood-zone polygons in the BDZI
const MAX_BYTES = 4.8e6;

// Every ZOI_s class is kept; the app groups them (see src/analysis/floodClasses.js).
const KEEP_FIELDS = ['OBJECTID', 'Description', 'Indicatif', 'No_rapport', 'Nm_rapport', 'Date_rapport', 'Version'];

if (!fs.existsSync(GPKG)) {
  console.error(`File not found: ${GPKG}`);
  process.exit(1);
}

const sql = (query) =>
  JSON.parse(execFileSync('sqlite3', ['-readonly', '-json', GPKG, query], { maxBuffer: 2e9 }).toString() || '[]');

// --- Inspect -----------------------------------------------------------------
console.log(`Layers in ${GPKG}:`);
for (const l of sql('select table_name, data_type, srs_id from gpkg_contents')) {
  console.log(`  ${l.table_name} (${l.data_type}, srs ${l.srs_id})`);
}
const [geomCol] = sql(`select column_name, srs_id from gpkg_geometry_columns where table_name = '${TABLE}'`);
if (!geomCol) throw new Error(`No ${TABLE} table in ${GPKG}`);
const fields = sql(`select name, type from pragma_table_info('${TABLE}')`);
console.log(`Fields of ${TABLE}: ${fields.map((f) => `${f.name} ${f.type}`).join(', ')}`);
console.log('Description values:', sql(`select Description, count(*) n from ${TABLE} group by 1 order by 2 desc`));
if (fields.some((f) => f.name === 'Version')) {
  console.log('Version values:', sql(`select Version, count(*) n from ${TABLE} group by 1`));
}

// --- Coordinates -------------------------------------------------------------
const R = 6378137;
const transforms = {
  3857: (x, y) => [((x / R) * 180) / Math.PI, ((2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * 180) / Math.PI],
  4326: (x, y) => [x, y],
};
const toWgs84 = transforms[geomCol.srs_id];
if (!toWgs84) {
  throw new Error(`Unsupported SRS ${geomCol.srs_id}: reproject first, e.g.
  ogr2ogr -t_srs EPSG:4326 out.gpkg ${GPKG}`);
}
const toNative = (lng, lat) =>
  geomCol.srs_id === 3857
    ? [(lng * Math.PI * R) / 180, R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))]
    : [lng, lat];

// --- GeoPackage geometry blob = GP header + (ISO or EWKB-flagged) WKB ---------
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
    const ring = () => {
      const pts = [];
      for (let i = 0, n = u32(); i < n; i++) {
        const x = f64(), y = f64();
        for (let k = 0; k < extra; k++) f64();
        pts.push(toWgs84(x, y));
      }
      return pts;
    };
    if (type === 1) { const x = f64(), y = f64(); for (let k = 0; k < extra; k++) f64(); return { type: 'Point', coordinates: toWgs84(x, y) }; }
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

// --- Extract -----------------------------------------------------------------
const [w, s, e, n] = FLOOD_LOCAL_DEMO_BBOX;
const [minX, minY] = toNative(w, s);
const [maxX, maxY] = toNative(e, n);
const present = KEEP_FIELDS.filter((f) => fields.some((x) => x.name === f));
const rows = sql(`
  select ${present.map((f) => `z."${f}"`).join(', ')}, hex(z."${geomCol.column_name}") as hex
  from ${TABLE} z join "rtree_${TABLE}_${geomCol.column_name}" r on r.id = z.OBJECTID
  where r.maxx >= ${minX} and r.minx <= ${maxX} and r.maxy >= ${minY} and r.miny <= ${maxY}`);

let features = [];
let unreadable = 0;
for (const row of rows) {
  try {
    const geometry = parseGpkgGeometry(Buffer.from(row.hex, 'hex'));
    const properties = Object.fromEntries(present.map((f) => [f, row[f] ?? null]));
    const clipped = bboxClip({ type: 'Feature', properties, geometry }, FLOOD_LOCAL_DEMO_BBOX);
    const g = clipped.geometry;
    g.coordinates = g.type === 'Polygon'
      ? g.coordinates.filter((r) => r.length >= 4)
      : g.coordinates.map((p) => p.filter((r) => r.length >= 4)).filter((p) => p.length);
    if (g.coordinates.length) features.push(clipped);
  } catch (err) {
    unreadable++;
    console.warn(`Skipping OBJECTID ${row.OBJECTID}: ${err.message}`);
  }
}

const totalHa = (fs2) => fs2.reduce((sum, f) => sum + area(f), 0) / 10000;
const rawHa = totalHa(features);
let out, size, tolerance;
for (tolerance of [0.00001, 0.00002, 0.00004, 0.00008, 0.00012]) {
  const simplified = features.map((f) => {
    try { return truncate(simplify(f, { tolerance }), { precision: 6, coordinates: 2 }); } catch { return f; }
  });
  out = featureCollection(simplified);
  size = Buffer.byteLength(JSON.stringify(out));
  if (size < MAX_BYTES) break;
}
const versions = [...new Set(out.features.map((f) => f.properties.Version).filter(Boolean))];
// Dates the file itself can confirm. The BDZI records no publication date:
//   dataVersion – the `Version` field ("Version des données", e.g. V2019-06)
//   fileDate    – when the GeoPackage layer was written (gpkg_contents.last_change)
const [{ last_change: layerWritten } = {}] = sql(`select last_change from gpkg_contents where table_name = '${TABLE}'`);
const fileDate = layerWritten ? layerWritten.slice(0, 10) : null;
const dataVersion = versions.length === 1 ? versions[0] : null;
out.metadata = {
  source: `BDZI (Base de données des zones à risque d'inondation), table ${TABLE}`,
  file: path.basename(GPKG),
  versions,
  dataVersion,
  fileDate,
  fileDateSource: `gpkg_contents.last_change of ${TABLE} (${layerWritten ?? 'missing'})`,
  bbox: FLOOD_LOCAL_DEMO_BBOX,
  simplifyToleranceDeg: tolerance,
  extracted: new Date().toISOString().slice(0, 10),
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out));

console.log(`\nWrote ${OUT}: ${out.features.length} polygons, ${(size / 1e6).toFixed(2)} MB`);
console.log(`  simplify tolerance ${tolerance}° (~${(tolerance * 111000).toFixed(0)} m), area ${rawHa.toFixed(0)} → ${totalHa(out.features).toFixed(0)} ha`);
console.log(`  unreadable: ${unreadable}`);
console.log(`  data version(s): ${versions.join(', ') || 'unknown'}; database file date: ${fileDate ?? 'unknown'}`);

// --- Context layers (province-wide) -------------------------------------------
// Read a whole table in batches (the geometry blobs are large)
function readTable(table, columns, where = '1=1') {
  const ids = sql(`select OBJECTID id from "${table}" where ${where} order by OBJECTID`).map((r) => r.id);
  const out = [];
  for (let i = 0; i < ids.length; i += 50) {
    const rows = sql(`select ${columns.map((c) => `"${c}"`).join(', ')}, hex(Shape) as hex
      from "${table}" where OBJECTID in (${ids.slice(i, i + 50).join(',')})`);
    for (const { hex, ...props } of rows) {
      try {
        out.push({ type: 'Feature', properties: props, geometry: parseGpkgGeometry(Buffer.from(hex, 'hex')) });
      } catch (err) {
        console.warn(`Skipping ${table} ${props.OBJECTID}: ${err.message}`);
      }
    }
  }
  return out;
}
const lighten = (f, tol) => {
  try { return truncate(tol ? simplify(f, { tolerance: tol }) : f, { precision: 6, coordinates: 2 }); } catch { return f; }
};

// Map sheets still in force. url: the official PDF (old http links redirect to https)
const sheets = readTable('Carto_ZI_S', ['OBJECTID', 'No_Carte', 'Nom_Carte', 'NO_RAPPORT', 'ECHELLE', 'ETAT', 'Hyperlien'],
  "ETAT in ('actif', 'partiellement remplacé')").map((f) => {
  const { Hyperlien, ...p } = f.properties;
  return lighten({ ...f, properties: { layer: 'sheet', ...p, url: (Hyperlien || '').trim().replace(/^http:/, 'https:') || null } }, 0.0001);
});
const lines = readTable('ZOI_l', ['OBJECTID', 'Description', 'No_rapport', 'Nm_rapport'])
  .map((f) => lighten({ ...f, properties: { layer: 'line', ...f.properties } }, 0.00005));
const points = readTable('CO_CRUE_p', ['OBJECTID', 'No_rapport', 'Cote_2_ans', 'Cote_20_ans', 'Cote_100_ans'])
  .map((f) => lighten({ ...f, properties: { layer: 'elevation', ...f.properties } }, 0));
// Reports that have digitized polygons: a sheet from one of these is not "PDF only"
const digitizedReports = sql(`select distinct trim(No_rapport) r from ${TABLE} where trim(coalesce(No_rapport, '')) <> ''`).map((r) => r.r);

const context = featureCollection([...sheets, ...lines, ...points]);
context.metadata = {
  source: `BDZI layers Carto_ZI_S (in force), ZOI_l, CO_CRUE_p from ${path.basename(GPKG)}`,
  versions,
  dataVersion,
  fileDate,
  digitizedReports,
  extracted: new Date().toISOString().slice(0, 10),
};
fs.writeFileSync(CONTEXT_OUT, JSON.stringify(context));
console.log(`\nWrote ${CONTEXT_OUT}: ${sheets.length} sheets, ${lines.length} lines, ${points.length} elevation points, ` +
  `${digitizedReports.length} digitized reports, ${(Buffer.byteLength(JSON.stringify(context)) / 1e6).toFixed(2)} MB`);
