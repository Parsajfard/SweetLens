import Spinner from '../Spinner.jsx';
import { fmtHa } from '../../analysis/assessment.js';
import { NOT_AVAILABLE, primaryUsage, fmtPct, floodSourceDetail } from '../../ui/display.js';
import { mapDateLabel, mapAgeNote } from '../../analysis/floodMapDate.js';

function Block({ title, loading, loadingLabel, error, children, testId, testValue }) {
  return (
    <section className="profile-block" data-testid={testId} data-value={testValue}>
      <h3>{title}</h3>
      {loading ? <Spinner label={loadingLabel} /> : error ? <p className="field-error small">{error}</p> : children}
    </section>
  );
}

const ICON = { ok: '✓', warn: '!', bad: '✕', pending: '' };

export default function AgriculturalProfile({ lot, flood, crop, cropLoading, cropError, exposure, rows }) {
  const floodLoading = !flood || flood.status === 'loading';
  const cropPending = cropLoading || (!crop && !cropError);
  const usage = primaryUsage(crop);
  const floodPct = exposure.floodedHa !== undefined ? (exposure.floodedHa / lot.areaHa) * 100 : null;
  const sheets = (flood?.sheets ?? []).filter((s) => s.coverPct >= 1);
  const inZone = flood?.status === 'flooded';
  const ageNote = inZone ? mapAgeNote(flood.mapReports) : null;
  const sourceDetail = floodSourceDetail(flood);

  return (
    <aside className="card profile-card">
      <h2 className="profile-title">Agricultural Profile</h2>

      <dl className="kv profile-kv">
        <dt>Land Use</dt>
        <dd>{cropError ? <span className="warn-text">{NOT_AVAILABLE}</span> : usage ? usage.text : <Spinner label="" />}</dd>
        <dt>Soil Capability</dt>
        <dd className="warn-text">{NOT_AVAILABLE}</dd>
        <dt>Agricultural Zoning</dt>
        <dd className="warn-text">{NOT_AVAILABLE}</dd>
      </dl>

      <div className="flood-meter">
        <div className="flood-meter-head">
          <span>Flood Exposure</span>
          <span>
            {floodLoading ? <Spinner label="" /> : floodPct !== null ? fmtPct(exposure.floodedHa, lot.areaHa) : <span className="warn-text">Unknown</span>}
          </span>
        </div>
        <div className="bar">
          <div className="bar-fill" style={{ width: `${Math.min(100, floodPct ?? 0)}%` }} />
        </div>
        <div className="bar-caption">
          {floodLoading ? '' : floodPct !== null ? `${fmtHa(exposure.floodedHa)} within mapped flood zones` : exposure.text}
        </div>
      </div>

      <Block title="Flood mapping status" loading={floodLoading} loadingLabel="Checking flood maps…">
        {flood && flood.status !== 'loading' && (
          <>
            <p className={exposure.state === 'unknown' ? 'warn-text strong' : 'strong'} data-testid="flood-mapping" data-value={flood.mapping}>
              {flood.mappingLabel}
            </p>
            {inZone && (
              <p className="small" data-testid="flood-map-date">
                {mapDateLabel(flood.mapReports)}
              </p>
            )}
            {ageNote && (
              <p className="warn-text small strong map-age-note" data-testid="map-age-note">
                {ageNote}
              </p>
            )}
            {flood.sourceLabel && (
              <p className="muted small" data-testid="flood-source" title={sourceDetail ?? undefined}>
                Source: {flood.sourceLabel}
              </p>
            )}
            {sheets.length > 0 && (
              <p className="muted small">
                Official map:{' '}
                {sheets.map((s, i) => (
                  <span key={s.number}>
                    {i > 0 && ', '}
                    {s.url ? <a href={s.url} target="_blank" rel="noreferrer">{s.number}</a> : s.number}
                  </span>
                ))}
              </p>
            )}
          </>
        )}
      </Block>

      <Block title="Flood exposure by class" loading={floodLoading} loadingLabel="Checking flood maps…">
        {exposure.state === 'unknown' ? (
          <p className="warn-text small">{exposure.text}</p>
        ) : flood?.byHazard?.length ? (
          <table className="mini-table">
            <tbody>
              {flood.byHazard.map((h) => (
                <tr key={h.hazard} data-testid="flood-class" data-class={h.hazard} data-value={h.ha}>
                  <td>{h.hazard}</td>
                  <td>{fmtHa(h.ha)}</td>
                  <td>{fmtPct(h.ha, lot.areaHa)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted small">Outside the mapped flood zone (0.0 ha).</p>
        )}
      </Block>

      <Block testId="top-crops" testValue={crop?.year} title={crop ? `Top crops (${crop.year})` : 'Top crops'} loading={cropPending} loadingLabel="Reading crop inventory…" error={cropError}>
        {crop && (
          <>
            {crop.topCrops.length ? (
              <table className="mini-table">
                <tbody>
                  {crop.topCrops.map((c) => (
                    <tr key={c.code}>
                      <td>{c.name}</td>
                      <td>{fmtHa(c.ha)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="muted small">No field crops detected.</p>
            )}
            {crop.pastureHa >= 0.05 && <p className="muted small">Plus pasture/forages: {fmtHa(crop.pastureHa)}</p>}
          </>
        )}
      </Block>

      <Block title="Data completeness">
        <ul className="checklist">
          {rows.map((r) => (
            <li key={r.id} className={r.tone}>
              <span className="check-icon" aria-hidden="true">{ICON[r.tone]}</span>
              <div>
                <div>
                  <b>{r.label}:</b> {r.tone === 'pending' ? <Spinner label="checking…" /> : r.status}
                </div>
                {r.source && (
                  <div className="muted small" title={(r.id === 'flood' && sourceDetail) || undefined}>
                    {r.source}
                  </div>
                )}
                {r.note && <div className="warn-text small strong">{r.note}</div>}
              </div>
            </li>
          ))}
        </ul>
      </Block>
    </aside>
  );
}
