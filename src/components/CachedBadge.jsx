import { STAGE_LABELS } from '../demo/demoFallback.js';

const savedLabel = (iso) =>
  new Date(iso).toLocaleString('en-CA', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

/** Small badge shown when any step of the current (demo) lot came from the saved snapshot. */
export function cachedSummary(cached) {
  const stages = Object.keys(cached ?? {});
  if (!stages.length) return null;
  const info = cached[stages[0]];
  return {
    parts: stages.map((s) => STAGE_LABELS[s] ?? s),
    savedAt: info.savedAt ? savedLabel(info.savedAt) : 'an earlier run',
    reasons: stages.map((s) => `${STAGE_LABELS[s] ?? s}: ${cached[s].reason}`),
  };
}

export default function CachedBadge({ cached }) {
  const summary = cachedSummary(cached);
  if (!summary) return null;
  return (
    <span
      className="cached-badge"
      title={`Live services failed or took over 8 s, so these parts use data saved on ${summary.savedAt}.\n${summary.reasons.join('\n')}`}
    >
      Cached data · {summary.parts.join(', ')}
    </span>
  );
}
