import { useEffect } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import { CROP_OVERLAY_OPACITY } from '../config.js';

// Leaflet tile layer that asks an ArcGIS ImageServer for each 256px tile via exportImage.
const ImageServerTileLayer = L.TileLayer.extend({
  getTileUrl(coords) {
    const size = this.getTileSize();
    const map = this._map;
    const nw = map.options.crs.project(map.unproject(coords.scaleBy(size), coords.z));
    const se = map.options.crs.project(
      map.unproject(coords.scaleBy(size).add(size), coords.z)
    );
    const params = new URLSearchParams({
      bbox: `${nw.x},${se.y},${se.x},${nw.y}`,
      bboxSR: '3857',
      imageSR: '3857',
      size: `${size.x},${size.y}`,
      format: 'png',
      f: 'image',
    });
    return `${this._url}/exportImage?${params}`;
  },
});

export default function CropOverlay({ url }) {
  const map = useMap();

  useEffect(() => {
    const layer = new ImageServerTileLayer(url, {
      opacity: CROP_OVERLAY_OPACITY,
      attribution: 'Crop inventory &copy; Agriculture and Agri-Food Canada',
    }).addTo(map);
    return () => layer.remove();
  }, [map, url]);

  return null;
}
