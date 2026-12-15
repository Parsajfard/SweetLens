/*
 * Local flood tiles (scripts/extract-flood-zones.mjs): a 0.25° grid of GeoJSON files plus an
 * index.json listing the tiles that exist and their data bounding boxes.
 * Only the tiles that intersect the lot's bounding box are fetched; every fetched tile (and
 * the index) is cached in memory for the rest of the session.
 */

const indexCache = new Map(); // baseUrl -> Promise<index>
const tileCache = new Map(); // tile url -> Promise<Feature[]>

const fetchJson = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
  return r.json();
};

/** Cached promise; a failed load is forgotten so the next lot can retry */
function cached(cache, key, load) {
  if (!cache.has(key)) {
    cache.set(
      key,
      load().catch((err) => {
        cache.delete(key);
        throw err;
      })
    );
  }
  return cache.get(key);
}

export const loadTileIndex = (baseUrl) => cached(indexCache, baseUrl, () => fetchJson(`${baseUrl}index.json`));

const overlaps = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

/** Keys of the tiles whose data bounding box meets `bbox` */
export function tilesFor(index, bbox) {
  return Object.entries(index.tiles ?? {})
    .filter(([, t]) => overlaps(t.bbox, bbox))
    .map(([key]) => key)
    .sort();
}

/**
 * Features of every tile that meets `bbox`, combined.
 * keyOf(feature, tileKey) identifies a feature: one already seen (same key) is dropped.
 * Returns { features, index, tiles: [keys] }.
 */
export async function loadTilesFor(baseUrl, bbox, keyOf) {
  const index = await loadTileIndex(baseUrl);
  const tiles = tilesFor(index, bbox);
  const lists = await Promise.all(
    tiles.map((key) =>
      cached(tileCache, `${baseUrl}${key}.geojson`, () => fetchJson(`${baseUrl}${key}.geojson`).then((fc) => fc.features ?? []))
    )
  );
  const seen = new Set();
  const features = [];
  lists.forEach((list, i) => {
    for (const f of list) {
      const k = keyOf(f, tiles[i]);
      if (k != null && seen.has(k)) continue;
      if (k != null) seen.add(k);
      features.push(f);
    }
  });
  return { features, index, tiles };
}

/** For tests: forget every cached index and tile */
export function clearTileCache() {
  indexCache.clear();
  tileCache.clear();
}
