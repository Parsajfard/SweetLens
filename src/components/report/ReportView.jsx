import { useState } from 'react';
import MapView from '../MapView.jsx';
import Spinner from '../Spinner.jsx';
import { DocIcon, DownloadIcon, ArrowLeftIcon } from '../assess/Icons.jsx';
import { fmtHa, DISCLAIMER } from '../../analysis/assessment.js';
import CachedBadge, { cachedSummary } from '../CachedBadge.jsx';
import { mapDateLong, mapAgeNote } from '../../analysis/floodMapDate.js';
import { fmtPct, floodSourceDetail, NOT_AVAILABLE, propertyTitle, placeLine, primaryUsage, missingData, todayLabel } from '../../ui/display.js';

function Row({ label, children }) {
  return (
    <tr data-testid="finding" data-label={label.trim()}>
      <th scope="row">{label}</th>
      <td>{children}</td>
    </tr>
  );
}

// Screen 3 – Generate the report (prints via window.print with the print stylesheet)
export default function ReportView({ data, exposure, rows, onBack }) {
  const { lot, point, municipality, flood, crop, cropLoading, cropError } = data;
  const [notes, setNotes] = useState('');
  const address = point?.label ?? null;
  const floodLoading = !flood || flood.status === 'loading';
  const cropPending = cropLoading || (!crop && !cropError);
  const usage = primaryUsage(crop);
  const missing = missingData({ rows, address });
  const cachedInfo = cachedSummary(data.cached);
  if (cachedInfo) {
    missing.unshift({
      label: 'Cached data',
      detail: `${cachedInfo.parts.join(', ')} from the snapshot saved ${cachedInfo.savedAt} (live services failed or took over 8 s)`,
    });
  }
  const floodPct = exposure.floodedHa !== undefined ? (exposure.floodedHa / lot.areaHa) * 100 : null;
  const pending = (label) => <Spinner label={label} />;
  const inZone = flood?.status === 'flooded';
  const ageNote = inZone ? mapAgeNote(flood.mapReports) : null;
  const sourceDetail = floodSourceDetail(flood);
  const na = <span className="warn-text">{NOT_AVAILABLE}</span>;

  return (
    <main className="view page-view report-view">
      <div className="eyebrow">
        {[address, placeLine(municipality), `Lot ${lot.number}`].filter(Boolean).join(' · ')}
      </div>
      <h1 className="page-title">Preliminary Collateral Assessment</h1>
      <div className="page-sub">
        Assessment date: {todayLabel()} <CachedBadge cached={data.cached} />
      </div>

      <div className="report-grid">
        <section className="card findings-card">
          <h2 className="card-heading">Key Findings</h2>
          <table className="findings">
            <tbody>
              <Row label="Total Property Area">{fmtHa(lot.areaHa)}</Row>
              <Row label="Cultivated Land">
                {cropPending ? pending('') : cropError ? na : `${fmtHa(crop.cultivatedHa)} (${fmtPct(crop.cultivatedHa, lot.areaHa)})`}
              </Row>
              <Row label="Mapped Flood Exposure">
                {floodLoading ? pending('') : floodPct !== null ? `${fmtPct(exposure.floodedHa, lot.areaHa)} (${fmtHa(exposure.floodedHa)})` : <span className="warn-text">{exposure.text}</span>}
              </Row>
              <Row label="Cropland Exposed">
                {exposure.state === 'loading' ? pending('') : exposure.state === 'ready'
                  ? `${fmtHa(exposure.exposedHa)}${crop?.cultivatedHa > 0 ? ` (${fmtPct(exposure.exposedHa, crop.cultivatedHa)} of cultivated)` : ''}`
                  : <span className="warn-text">{exposure.text}</span>}
              </Row>
              <Row label="Flood Mapping">{floodLoading ? pending('') : flood.mappingLabel}</Row>
              {flood?.byHazard?.map((h) => (
                <Row key={h.hazard} label={`  · ${h.hazard}`}>{`${fmtHa(h.ha)} (${fmtPct(h.ha, lot.areaHa)})`}</Row>
              ))}
              {inZone && <Row label="Flood map date">{mapDateLong(flood.mapReports)}</Row>}
              {!floodLoading && flood.sourceLabel && (
                <Row label="Flood data source">
                  {flood.sourceLabel}
                  {sourceDetail && <span className="muted">; {sourceDetail}</span>}
                </Row>
              )}
              <Row label="Land Use">{cropError ? na : usage ? usage.text : pending('')}</Row>
              <Row label="Main Crops">
                {cropPending ? pending('') : cropError ? na : crop.topCrops.length
                  ? crop.topCrops.map((c) => `${c.name} ${fmtHa(c.ha)}`).join(', ')
                  : 'None detected'}
              </Row>
              <Row label="Soil Capability">{na}</Row>
              <Row label="Agricultural Zoning">{na}</Row>
            </tbody>
          </table>
          {ageNote && (
            <p className="warn-text strong map-age-note" data-testid="map-age-note">
              {ageNote}
            </p>
          )}

          <h3 className="sub-title">Missing data – to investigate</h3>
          <ul className="missing-list">
            {missing.map((m) => (
              <li key={m.label}>
                <b>{m.label}:</b> {m.detail}
              </li>
            ))}
          </ul>

          <h3 className="sub-title">Additional Notes</h3>
          <textarea
            className="notes"
            placeholder="Add supportive notes…"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
          <div className="notes-print">{notes || '—'}</div>
        </section>

        <aside className="card parcel-card">
          <h2 className="parcel-title">{propertyTitle(address, lot)}</h2>
          <div className="page-sub">{placeLine(municipality) || 'Municipality not available'} · Lot {lot.number}</div>
          <MapView
            className="parcel-snapshot"
            lot={lot}
            marker={point ?? data.lotCentre}
            showFlood
            floodedGeojson={data.floodedGeojson}
            interactive={false}
          />
          <button type="button" className="btn btn-primary btn-lg btn-block" onClick={() => window.print()}>
            <DocIcon /> Export Assessment
          </button>
          <button type="button" className="btn btn-outline btn-lg btn-block" disabled title="Portfolio saving is not available yet">
            <DownloadIcon /> Save to Portfolio
          </button>
          <p className="muted small center">Saving to a portfolio is not available yet.</p>
        </aside>
      </div>

      <footer className="disclaimer">{DISCLAIMER}</footer>

      <button type="button" className="btn btn-back" onClick={onBack}>
        <ArrowLeftIcon /> Back to Property
      </button>
    </main>
  );
}
