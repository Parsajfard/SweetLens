import { useMapEvents } from 'react-leaflet';

// Lets the user set the point by clicking the map (for fields with no civic address).
export default function MapClickHandler({ onClick }) {
  useMapEvents({
    click(e) {
      onClick({ lat: e.latlng.lat, lng: e.latlng.lng });
    },
  });
  return null;
}
