import Spinner from '../Spinner.jsx';
import CachedBadge from '../CachedBadge.jsx';
import { fmtHa } from '../../analysis/assessment.js';
import { propertyTitle, placeLine, primaryUsage } from '../../ui/display.js';

export default function PropertyCard({ address, lot, municipality, crop, cropLoading, cropError, cached, onViewDetails }) {
  const usage = primaryUsage(crop);
  return (
    <div className="card property-card">
      <h2 className="property-title">{propertyTitle(address, lot)}</h2>
      <CachedBadge cached={cached} />
      <div className="property-place">
        {municipality.loading ? <Spinner label="Finding municipality…" /> : placeLine(municipality) || 'Municipality not available'}
      </div>
      <dl className="kv">
        <dt>Cadastral Lot</dt>
        <dd>{lot.number}</dd>
        <dt>Total Area</dt>
        <dd>{fmtHa(lot.areaHa)}</dd>
        <dt>Primary Usage</dt>
        <dd>
          {cropError ? (
            <span className="warn-text">Not available</span>
          ) : usage ? (
            <span title={usage.note}>{usage.text}</span>
          ) : cropLoading || !crop ? (
            <Spinner label="" />
          ) : null}
        </dd>
      </dl>
      <button type="button" className="btn btn-primary btn-block" onClick={onViewDetails}>
        View Property Details
      </button>
    </div>
  );
}
