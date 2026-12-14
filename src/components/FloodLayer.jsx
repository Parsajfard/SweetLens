import { GeoJSON, Pane } from 'react-leaflet';
import { FLOOD_STYLE } from '../config.js';

// Flooded part of the lot, in its own pane so it always sits above the lot outline.
export default function FloodLayer({ floodedGeojson, lotNumber }) {
  if (!floodedGeojson) return null;
  return (
    <Pane name="flood" style={{ zIndex: 450 }}>
      <GeoJSON
        key={lotNumber} // GeoJSON doesn't react to new data; remount per lot
        data={floodedGeojson}
        style={FLOOD_STYLE}
        interactive={false}
      />
    </Pane>
  );
}
