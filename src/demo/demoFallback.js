/*
 * Demo safety net: for the lots in DEMO_LOTS / DEMO_BACKUP_LOTS, every live step
 * (lot, municipality, flood, crop) races an 8-second timer. If the step fails, is too slow,
 * or returns an unusable answer, the result saved by `npm run snapshot` is used instead.
 * Other lots are untouched: their live call runs exactly as before.
 */
import { DEMO_LOTS, DEMO_BACKUP_LOTS, DEMO_LIVE_TIMEOUT_MS, demoSnapshotUrl } from '../config.js';

const ALL_DEMO_LOTS = [...DEMO_LOTS, ...DEMO_BACKUP_LOTS];
export const isDemoLot = (lotNumber) => ALL_DEMO_LOTS.some((d) => d.number === lotNumber);

export const STAGE_LABELS = { lot: 'cadastre', municipality: 'municipality', flood: 'flood', crop: 'crops' };

const snapshots = new Map();
export function loadSnapshot(lotNumber) {
  if (!snapshots.has(lotNumber)) {
    const p = fetch(demoSnapshotUrl(lotNumber)).then((r) => {
      if (!r.ok) throw new Error(`no saved snapshot (HTTP ${r.status})`);
      return r.json();
    });
    p.catch(() => snapshots.delete(lotNumber)); // retry next time
    snapshots.set(lotNumber, p);
  }
  return snapshots.get(lotNumber);
}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer within ${ms / 1000} s`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Run one pipeline step with the demo fallback.
 * Resolves { value, cached: false } or { value, cached: true, reason, savedAt }.
 * Rejects only when the live step fails and there is no usable snapshot (same as without a fallback).
 */
export async function withDemoFallback(
  lotNumber,
  stage,
  live,
  { isUsable = () => true, timeoutMs = DEMO_LIVE_TIMEOUT_MS, load = loadSnapshot } = {}
) {
  if (!isDemoLot(lotNumber)) return { value: await live(), cached: false };

  let liveError = null;
  let liveValue;
  try {
    liveValue = await withTimeout(Promise.resolve().then(live), timeoutMs);
    if (isUsable(liveValue)) return { value: liveValue, cached: false };
  } catch (err) {
    liveError = err;
  }
  const reason = liveError ? liveError.message : 'live services gave no usable answer';

  let saved;
  try {
    const snapshot = await load(lotNumber);
    if (!snapshot?.results || !(stage in snapshot.results)) throw new Error(`snapshot has no "${stage}" result`);
    saved = { value: snapshot.results[stage], savedAt: snapshot.savedAt };
  } catch (snapErr) {
    console.warn(`Demo lot ${lotNumber}: ${stage} – live failed (${reason}) and ${snapErr.message}`);
    if (liveError) throw liveError;
    return { value: liveValue, cached: false };
  }
  console.warn(`Demo lot ${lotNumber}: ${stage} from saved snapshot (${reason})`);
  return { value: saved.value, cached: true, reason, savedAt: saved.savedAt };
}
