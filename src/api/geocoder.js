import { ADDRESS_GEOCODER_URL } from '../config.js';
import { apiFetch } from './http.js';

const MAX_CANDIDATES = 5;

/**
 * Look up an address with the Adresses Québec geocoder.
 * Returns up to 5 candidates: { label, score, lat, lng }.
 */
export async function searchAddress(text) {
  const params = new URLSearchParams({
    SingleLine: text,
    outSR: '4326', // WGS84 lat/lng
    maxLocations: String(MAX_CANDIDATES),
    f: 'json',
  });

  const response = await apiFetch(
    `${ADDRESS_GEOCODER_URL}/findAddressCandidates?${params}`
  );
  if (!response.ok) {
    throw new Error(`Geocoder request failed (HTTP ${response.status})`);
  }

  const data = await response.json();
  console.log('Geocoder raw response:', data);

  // ArcGIS reports errors inside a 200 response
  if (data.error) {
    throw new Error(data.error.message || 'Geocoder returned an error');
  }

  return (data.candidates || []).slice(0, MAX_CANDIDATES).map((c) => ({
    label: c.address,
    score: c.score,
    lat: c.location.y,
    lng: c.location.x,
  }));
}
