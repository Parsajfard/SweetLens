import { useState } from 'react';
import MapView from '../MapView.jsx';
import MetricCards from './MetricCards.jsx';
import AgriculturalProfile from './AgriculturalProfile.jsx';
import { DocIcon, ArrowLeftIcon } from './Icons.jsx';
import Spinner from '../Spinner.jsx';
import CachedBadge from '../CachedBadge.jsx';
import { propertyTitle, placeLine, regionLabel } from '../../ui/display.js';

// Screen 2 – Assess the land
export default function AssessView({ data, exposure, rows, onBack, onReport }) {
  const { lot, point, municipality, flood, crop, cropLoading, cropError, cropService } = data;
  const [layers, setLayers] = useState({ boundary: true, flood: true, crops: false });
  const toggle = (k) => setLayers((l) => ({ ...l, [k]: !l[k] }));
  const region = regionLabel(municipality);

  return (
    <main className="view page-view assess-view">
      <div className="page-head">
        <div>
          <div className="eyebrow">
            Property Overview <CachedBadge cached={data.cached} />
          </div>
          <h1 className="page-title">{propertyTitle(point?.label, lot)}</h1>
          <div className="page-sub">
            {municipality.loading ? (
              <Spinner label="Finding municipality…" />
            ) : (
              [placeLine(municipality) || 'Municipality not available', `Lot ${lot.number}`].join(' · ')
            )}
          </div>
        </div>
        <button type="button" className="btn btn-primary btn-lg" onClick={onReport}>
          <DocIcon /> Review Assessment
        </button>
      </div>

      <MetricCards lot={lot} flood={flood} crop={crop} cropLoading={cropLoading} cropError={cropError} exposure={exposure} />

      <div className="assess-body">
        <MapView
          className="assess-map card"
          lot={lot}
          marker={point ?? data.lotCentre}
          showBoundary={layers.boundary}
          showFlood={layers.flood}
          floodedGeojson={data.floodedGeojson}
          cropService={layers.crops ? cropService : null}
        >
          <div className="map-legend">
            <div className="legend-title">Map Overlays</div>
            <label>
              <input type="checkbox" checked={layers.boundary} onChange={() => toggle('boundary')} />
              <span className="swatch boundary" /> Property boundary
            </label>
            <label>
              <input type="checkbox" checked={layers.flood} onChange={() => toggle('flood')} />
              <span className="swatch flood" /> Flood zones
            </label>
            <label>
              <input type="checkbox" checked={layers.crops} onChange={() => toggle('crops')} />
              <span className="swatch crops" /> Cultivated land ({cropService.year} crop inventory)
            </label>
          </div>
          {region && <div className="map-chip">Region: <b>{region}</b></div>}
          <button type="button" className="btn btn-back map-back" onClick={onBack}>
            <ArrowLeftIcon /> Back to Search
          </button>
        </MapView>

        <AgriculturalProfile
          lot={lot}
          flood={flood}
          crop={crop}
          cropLoading={cropLoading}
          cropError={cropError}
          exposure={exposure}
          rows={rows}
        />
      </div>
    </main>
  );
}
