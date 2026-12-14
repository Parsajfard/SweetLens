import PropertySearch from './PropertySearch.jsx';
import PropertyCard from './PropertyCard.jsx';
import MapView from '../MapView.jsx';
import Spinner from '../Spinner.jsx';
import { regionLabel } from '../../ui/display.js';
import DemoProperties from './DemoProperties.jsx';

// Screen 1 – Locate the property
export default function LocateView({ data, onAddressSelect, onLotSearch, onDemoSelect, onMapClick, onViewDetails }) {
  const { lot, lotLoading, lotError, point, flyTarget, municipality } = data;
  const region = lot ? regionLabel(municipality) : null;
  const marker = point ?? data.lotCentre;

  return (
    <main className="view locate-view">
      <aside className="locate-panel">
        <h1 className="page-title">Find a Property</h1>
        <p className="page-intro">Search by civic address or cadastral lot to begin an agricultural collateral review.</p>
        <PropertySearch onAddressSelect={onAddressSelect} onLotSearch={onLotSearch} lotLoading={lotLoading} />
        <DemoProperties onSelect={onDemoSelect} disabled={lotLoading} />

        <div className="locate-result">
          {lotLoading && <Spinner label="Finding cadastral lot…" />}
          {!lotLoading && lotError && <p className="field-error">{lotError}</p>}
          {!lotLoading && lot && (
            <>
              <p className="result-count">1 property found</p>
              <PropertyCard
                address={point?.label ?? null}
                lot={lot}
                municipality={municipality}
                crop={data.crop}
                cropLoading={data.cropLoading}
                cropError={data.cropError}
                cached={data.cached}
                onViewDetails={onViewDetails}
              />
            </>
          )}
        </div>
      </aside>

      <MapView className="locate-map" lot={lot} marker={lot ? marker : null} flyTarget={flyTarget} onMapClick={onMapClick}>
        {region && <div className="map-chip">Region: <b>{region}</b></div>}
      </MapView>
    </main>
  );
}
