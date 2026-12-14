import { MapContainer, TileLayer, CircleMarker, ZoomControl } from 'react-leaflet';
import './leafletIcon.js';
import MapClickHandler from './MapClickHandler.jsx';
import MapFlyTo from './MapFlyTo.jsx';
import LotLayer from './LotLayer.jsx';
import CropOverlay from './CropOverlay.jsx';
import FloodLayer from './FloodLayer.jsx';
import {
  ESRI_WORLD_IMAGERY_URL,
  ESRI_LABELS_URL,
  ESRI_ATTRIBUTION,
  MAP_INITIAL_CENTER,
  MAP_INITIAL_ZOOM,
} from '../config.js';

const MARKER_STYLE = { color: '#0d4e32', weight: 5, fillColor: '#ffffff', fillOpacity: 1 };

/*
 * One map component for all views.
 *   interactive=false  → static snapshot (report): no drag/zoom/click
 *   children           → overlay controls positioned over the map (legend, buttons, chips)
 */
export default function MapView({
  lot,
  marker,
  floodedGeojson,
  showBoundary = true,
  showFlood = false,
  cropService = null,
  flyTarget = null,
  onMapClick = null,
  interactive = true,
  className = '',
  children,
}) {
  return (
    <div className={`map-wrapper ${className}`}>
      <MapContainer
        className="map-container"
        center={MAP_INITIAL_CENTER}
        zoom={MAP_INITIAL_ZOOM}
        zoomControl={false}
        dragging={interactive}
        scrollWheelZoom={interactive}
        doubleClickZoom={interactive}
        touchZoom={interactive}
        boxZoom={interactive}
        keyboard={interactive}
      >
        <TileLayer url={ESRI_WORLD_IMAGERY_URL} attribution={ESRI_ATTRIBUTION} />
        {cropService && <CropOverlay url={cropService.url} />}
        <TileLayer url={ESRI_LABELS_URL} />
        {interactive && <ZoomControlBottomRight />}
        {onMapClick && <MapClickHandler onClick={onMapClick} />}
        {flyTarget && <MapFlyTo target={flyTarget} />}
        {showBoundary ? <LotLayer lot={lot} /> : <LotLayer lot={lot} hidden />}
        {showFlood && <FloodLayer floodedGeojson={floodedGeojson} lotNumber={lot?.number} />}
        {marker && (
          <CircleMarker center={[marker.lat, marker.lng]} radius={10} pathOptions={MARKER_STYLE} interactive={false} pane="markerPane" />
        )}
      </MapContainer>
      {children}
    </div>
  );
}

// Zoom buttons in the bottom-right corner, as in the wireframes
function ZoomControlBottomRight() {
  return <ZoomControl position="bottomright" />;
}
