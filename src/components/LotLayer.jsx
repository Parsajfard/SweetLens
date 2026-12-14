import { useEffect } from 'react';
import { GeoJSON, useMap } from 'react-leaflet';
import L from 'leaflet';

const LOT_STYLE = {
  color: '#ffffff',
  weight: 3,
  fillColor: '#ffffff',
  fillOpacity: 0.15,
};

// Draws the lot outline and fits the map to it whenever the lot changes.
// hidden: still fits the map to the lot, but draws no outline
export default function LotLayer({ lot, hidden = false }) {
  const map = useMap();

  useEffect(() => {
    if (!lot) return;
    const bounds = L.geoJSON(lot.geojson).getBounds();
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [40, 40] });
  }, [map, lot]);

  if (!lot || hidden) return null;
  // GeoJSON doesn't react to new data, so remount it per lot via key
  return <GeoJSON key={lot.number} data={lot.geojson} style={LOT_STYLE} />;
}
