import { useEffect } from 'react';
import { useMap } from 'react-leaflet';

// Moves the map whenever `target` changes. target: { lat, lng, zoom }
export default function MapFlyTo({ target }) {
  const map = useMap();
  useEffect(() => {
    if (target) map.flyTo([target.lat, target.lng], target.zoom);
  }, [map, target]);
  return null;
}
