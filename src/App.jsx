import { useEffect, useMemo, useRef, useState } from 'react';
import { pointOnFeature } from '@turf/turf';
import AppHeader from './components/layout/AppHeader.jsx';
import LocateView from './components/locate/LocateView.jsx';
import AssessView from './components/assess/AssessView.jsx';
import ReportView from './components/report/ReportView.jsx';
import { exposureView, completenessRows } from './analysis/assessment.js';
import { withDemoFallback } from './demo/demoFallback.js';
import { fetchLotAtPoint, fetchLotByNumber, normaliseLotNumber } from './api/cadastre.js';
import { analyseCropland } from './api/cropInventory.js';
import { lookupFlood } from './api/floodLookup.js';
import { fetchMunicipality } from './api/municipality.js';
import { MAP_SEARCH_ZOOM, CROP_INVENTORY_SERVICES } from './config.js';

// Hash routing (works on static hosting: the server only ever sees /SweetLens/):
//   #/locate   #/assess?lot=6440843   #/report?lot=6440843
// The lot number in the hash lets a refresh (or a shared link) reload the same lot.
const VIEWS = ['locate', 'assess', 'report'];
function readHash() {
  const [path, query = ''] = window.location.hash.replace(/^#\/?/, '').split('?');
  const lotParam = new URLSearchParams(query).get('lot');
  return {
    view: VIEWS.includes(path) ? path : 'locate',
    lotNumber: lotParam ? normaliseLotNumber(lotParam) : null,
  };
}
const hashFor = (view, lotNumber) =>
  `#/${view}${lotNumber ? `?lot=${lotNumber.replace(/\s/g, '')}` : ''}`;

export default function App() {
  const [route, setRoute] = useState(readHash);
  const view = route.view;
  useEffect(() => {
    const onHash = () => setRoute(readHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // The selected point: { lat, lng, label? }
  const [point, setPoint] = useState(null);
  // Where the map should fly to: { lat, lng, zoom }
  const [flyTarget, setFlyTarget] = useState(null);
  // The selected cadastral lot: { number, geojson: FeatureCollection, areaHa }
  const [lot, setLot] = useState(null);
  const [lotLoading, setLotLoading] = useState(false);
  const [lotError, setLotError] = useState(null);

  // Flood result for the current lot:
  //   { forLot, status: 'loading' | 'flooded' | 'no-polygon' | 'unavailable',
  //     mapping, mappingLabel, sheets, … }  – see api/floodLookup.js
  const [flood, setFlood] = useState(null);

  // Crop analysis: { year, cultivatedHa, exposedHa, pastureHa, topCrops, … } – see api/cropInventory.js
  const [crop, setCrop] = useState(null);
  const [cropLoading, setCropLoading] = useState(false);
  const [cropError, setCropError] = useState(null);
  // Year used for the overlay: the one the last analysis succeeded with
  const [cropYear, setCropYear] = useState(CROP_INVENTORY_SERVICES[0].year);
  const cropService =
    CROP_INVENTORY_SERVICES.find((s) => s.year === cropYear) ?? CROP_INVENTORY_SERVICES[0];

  // Municipality of the current lot: { loading, data: { name, mrc } | null, error }
  const [municipality, setMunicipality] = useState({ loading: false, data: null, error: null });

  // Demo safety net: which steps of the current lot came from the saved snapshot
  //   { lot?: info, municipality?: info, flood?: info, crop?: info }, info = { reason, savedAt }
  const [cached, setCached] = useState({});
  const markCached = (stage, result) =>
    setCached((c) => {
      if (!result.cached && !c[stage]) return c;
      const next = { ...c };
      if (result.cached) next[stage] = { reason: result.reason, savedAt: result.savedAt };
      else delete next[stage];
      return next;
    });

  // Only the latest lot request may update state (ignores slow, stale replies)
  const lotRequestId = useRef(0);

  // Navigate (adds a history entry, so the browser's Back button works too)
  const go = (v, lotNumber = lot?.number) => {
    window.location.hash = hashFor(v, lotNumber);
    setRoute({ view: v, lotNumber: lotNumber ?? null });
    window.scrollTo(0, 0);
  };

  // Keep the hash's lot number in step with the selected lot (no new history entry)
  useEffect(() => {
    if (!lot) return;
    const wanted = hashFor(view, lot.number);
    if (window.location.hash !== wanted) window.history.replaceState(null, '', wanted);
    setRoute((r) => (r.lotNumber === lot.number ? r : { ...r, lotNumber: lot.number }));
  }, [lot, view]);

  // Hash names a lot that isn't loaded (refresh, shared link, Back/Forward): load it
  const requestedFromHash = useRef(null);
  useEffect(() => {
    const wanted = route.lotNumber;
    if (!wanted || lot?.number === wanted || requestedFromHash.current === wanted) return;
    requestedFromHash.current = wanted;
    handleLotSearch(wanted);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.lotNumber]);

  async function loadLot(fetcher, notFoundMessage) {
    const requestId = ++lotRequestId.current;
    setLot(null);
    setLotError(null);
    setLotLoading(true);
    setCached({});
    try {
      const { value: result, ...how } = await fetcher();
      if (requestId !== lotRequestId.current) return null;
      if (!result) setLotError(notFoundMessage);
      markCached('lot', how);
      setLot(result);
      return result;
    } catch (err) {
      if (requestId !== lotRequestId.current) return null;
      console.error(err);
      setLotError(`Cadastre lookup failed: ${err.message}`);
      return null;
    } finally {
      if (requestId === lotRequestId.current) setLotLoading(false);
    }
  }

  // Look up the lot's municipality (independent of the other sections)
  useEffect(() => {
    if (!lot) {
      setMunicipality({ loading: false, data: null, error: null });
      return;
    }
    let cancelled = false;
    setMunicipality({ loading: true, data: null, error: null });
    withDemoFallback(lot.number, 'municipality', () => fetchMunicipality(lot.geojson), { isUsable: Boolean })
      .then((r) => {
        if (cancelled) return;
        markCached('municipality', r);
        setMunicipality({ loading: false, data: r.value, error: null });
      })
      .catch((err) => {
        if (cancelled) return;
        console.error(err);
        setMunicipality({ loading: false, data: null, error: err.message });
      });
    return () => {
      cancelled = true;
    };
  }, [lot]);

  // Fetch and analyse flood zones whenever the lot changes
  useEffect(() => {
    if (!lot) {
      setFlood(null);
      return;
    }
    let cancelled = false;
    setFlood({ forLot: lot, status: 'loading' });
    withDemoFallback(lot.number, 'flood', () => lookupFlood(lot.geojson), {
      isUsable: (r) => r.status !== 'unavailable' && !r.contextError,
    }).then(({ value: result, ...how }) => {
      if (cancelled) return;
      markCached('flood', how);
      console.log(`Flood lookup (${result.mappingLabel}, source: ${result.source}):`, result);
      setFlood({ forLot: lot, ...result });
    });
    return () => {
      cancelled = true;
    };
  }, [lot]);

  // Run the crop analysis once the lot's flood result is known
  const floodReady = flood && flood.forLot === lot && flood.status !== 'loading';
  const floodedGeojson = floodReady ? flood.floodedGeojson ?? null : null;
  useEffect(() => {
    setCrop(null);
    setCropError(null);
    if (!lot) {
      setCropLoading(false);
      return;
    }
    setCropLoading(true);
    if (!floodReady) return; // wait for the flood step
    let cancelled = false;
    withDemoFallback(lot.number, 'crop', () => analyseCropland(lot.geojson, floodedGeojson))
      .then(({ value: result, ...how }) => {
        if (cancelled) return;
        markCached('crop', how);
        console.log(`Lot ${lot.number} – unrounded values (ha):`, {
          lot: lot.areaHa,
          cultivated: result.cultivatedHa,
          flooded: flood?.floodedHa ?? null,
          exposed: result.exposedHa,
        });
        console.log('Crop analysis:', result);
        setCrop(result);
        setCropYear(result.year);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error(err);
        setCropError(`Crop analysis failed: ${err.message}`);
      })
      .finally(() => {
        if (!cancelled) setCropLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [lot, floodReady, floodedGeojson]);

  function selectPoint(lat, lng, label) {
    setPoint({ lat, lng, label });
    loadLot(
      async () => ({ value: await fetchLotAtPoint(lat, lng), cached: false }),
      'No cadastral lot found at this point.'
    );
  }

  function handleAddressSelect(candidate) {
    setFlyTarget({ lat: candidate.lat, lng: candidate.lng, zoom: MAP_SEARCH_ZOOM });
    selectPoint(candidate.lat, candidate.lng, candidate.label);
  }

  function handleMapClick({ lat, lng }) {
    selectPoint(lat, lng, null);
  }

  function handleLotSearch(lotNumber) {
    setPoint(null);
    return loadLot(
      () => withDemoFallback(lotNumber, 'lot', () => fetchLotByNumber(lotNumber), { isUsable: Boolean }),
      `No lot found with number ${lotNumber}.`
    );
  }

  // Demo properties: one click → lot loaded → straight to the Assess screen
  async function handleDemoSelect(lotNumber) {
    const found = await handleLotSearch(lotNumber);
    if (found) go('assess', found.number);
  }

  // Marker position when the lot was found by number (no clicked point): a point inside the lot
  const lotCentre = useMemo(() => {
    if (!lot) return null;
    try {
      const [lng, lat] = pointOnFeature(lot.geojson.features[0]).geometry.coordinates;
      return { lat, lng };
    } catch {
      return null;
    }
  }, [lot]);

  const floodForLot = flood && flood.forLot === lot ? flood : null;
  const data = {
    lot, lotLoading, lotError, point, flyTarget, municipality, lotCentre,
    flood: floodForLot, floodedGeojson, crop, cropLoading, cropError, cropService, cached,
  };
  const exposure = exposureView({ flood: floodForLot, crop, cropLoading, cropError });
  const rows = completenessRows({
    lot, lotLoading, lotError, flood: floodForLot, crop, cropLoading, cropError,
    preferredCropYear: CROP_INVENTORY_SERVICES[0].year,
  });

  // Assess and Report need a lot; without one, show Locate
  const current = lot ? view : 'locate';

  return (
    <div className="app">
      <AppHeader />
      {current === 'locate' && (
        <LocateView
          data={data}
          onAddressSelect={handleAddressSelect}
          onLotSearch={handleLotSearch}
          onDemoSelect={handleDemoSelect}
          onMapClick={handleMapClick}
          onViewDetails={() => go('assess')}
        />
      )}
      {current === 'assess' && (
        <AssessView data={data} exposure={exposure} rows={rows} onBack={() => go('locate')} onReport={() => go('report')} />
      )}
      {current === 'report' && <ReportView data={data} exposure={exposure} rows={rows} onBack={() => go('assess')} />}
    </div>
  );
}
