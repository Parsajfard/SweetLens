import MetricCard from './MetricCard.jsx';
import { CircleIcon, DiamondIcon, ArcIcon, TriangleIcon } from './Icons.jsx';
import { NOT_AVAILABLE, todayLabel } from '../../ui/display.js';

const ha = (n) => ({ number: n.toFixed(1), unit: ' ha' });

export default function MetricCards({ lot, flood, crop, cropLoading, cropError, exposure }) {
  const floodLoading = !flood || flood.status === 'loading';
  const cropPending = cropLoading || (!crop && !cropError);
  const unknown = { text: 'Unknown', tone: 'warn-text' };

  return (
    <div className="metric-grid">
      <MetricCard
        icon={<CircleIcon />}
        title="Total Area"
        testId="metric-total-area"
        rawValue={lot.areaHa}
        value={ha(lot.areaHa)}
        lines={['Cadastre du Québec', { text: `Updated: ${NOT_AVAILABLE}`, tone: 'warn-text' }]}
      />
      <MetricCard
        icon={<DiamondIcon />}
        title="Cultivated Land"
        testId="metric-cultivated"
        rawValue={crop?.cultivatedHa}
        loading={cropPending}
        error={cropError && 'Crop data unavailable'}
        value={crop && { ...ha(crop.cultivatedHa), extra: ` ${Math.round(crop.cropShareOfLot * 100)}%` }}
        lines={crop ? ['AAFC Annual Crop Inventory', `${crop.year} growing season`] : ['AAFC Annual Crop Inventory']}
      />
      <MetricCard
        icon={<ArcIcon />}
        iconTone="teal"
        title="Flood Exposure"
        testId="metric-flooded"
        rawValue={exposure.floodedHa ?? (exposure.state === 'unknown' ? 'unknown' : undefined)}
        loading={floodLoading}
        value={
          exposure.state === 'unknown'
            ? unknown
            : exposure.floodedHa !== undefined
              ? { ...ha(exposure.floodedHa), extra: ` ${Math.round((exposure.floodedHa / lot.areaHa) * 100)}%` }
              : null
        }
        lines={
          floodLoading
            ? []
            : exposure.state === 'unknown'
              ? [{ text: exposure.text, tone: 'warn-text' }]
              : [flood.sourceLabel, flood.mappingLabel]
        }
      />
      <MetricCard
        icon={<TriangleIcon />}
        iconTone="sand"
        title="Cropland Exposed"
        testId="metric-exposed"
        rawValue={exposure.state === 'ready' ? exposure.exposedHa : exposure.state === 'unknown' ? 'unknown' : undefined}
        loading={exposure.state === 'loading'}
        value={exposure.state === 'ready' ? ha(exposure.exposedHa) : unknown}
        lines={
          exposure.state === 'ready'
            ? ['Crop inventory + flood map + cadastre', `Calculated: ${todayLabel()}`]
            : exposure.state === 'loading'
              ? []
              : [{ text: exposure.text, tone: 'warn-text' }]
        }
      />
    </div>
  );
}
