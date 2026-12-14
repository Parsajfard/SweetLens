import Spinner from '../Spinner.jsx';

/* value: { number, unit } | { text, tone } ; lines: source / update lines under the value */
export default function MetricCard({ icon, iconTone = 'green', title, value, loading, error, lines = [] }) {
  return (
    <div className="card metric-card">
      <div className="metric-head">
        <span className={`card-icon ${iconTone}`}>{icon}</span>
        <span className="metric-title">{title}</span>
      </div>
      <div className="metric-value">
        {loading ? (
          <Spinner label="" />
        ) : error ? (
          <span className="field-error small">{error}</span>
        ) : value?.number !== undefined ? (
          <>
            {value.number}
            <span className="metric-unit">{value.unit}</span>
            {value.extra && <span className="metric-extra">{value.extra}</span>}
          </>
        ) : (
          <span className={`metric-text ${value?.tone || ''}`}>{value?.text}</span>
        )}
      </div>
      <div className="metric-lines">
        {lines
          .map((l) => (typeof l === 'string' ? { text: l } : l))
          .filter((l) => l?.text)
          .map((l, i) => (
            <div key={i} className={l.tone || ''}>{l.text}</div>
          ))}
      </div>
    </div>
  );
}
