import { pointOnFeature } from '@turf/turf';
import { MUNICIPALITY_LAYER_URL } from '../config.js';
import { apiFetch } from './http.js';

/** Municipality containing the lot (a point guaranteed inside it): { name, mrc } or null. */
export async function fetchMunicipality(lotGeojson) {
  const [lng, lat] = pointOnFeature(lotGeojson.features[0]).geometry.coordinates;
  const params = new URLSearchParams({
    geometry: `${lng},${lat}`,
    geometryType: 'esriGeometryPoint',
    inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    outFields: 'MUS_NM_MUN,MUS_NM_MRC',
    returnGeometry: 'false',
    f: 'json',
  });
  const response = await apiFetch(`${MUNICIPALITY_LAYER_URL}/query?${params}`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  console.log('Municipality raw response:', data);
  if (data.error) throw new Error(data.error.message || 'service error');
  const a = data.features?.[0]?.attributes;
  return a ? { name: a.MUS_NM_MUN, mrc: a.MUS_NM_MRC } : null;
}
