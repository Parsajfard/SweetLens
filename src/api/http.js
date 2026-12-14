/*
 * The one place the app talks to the government map services.
 * Every call in src/api/ goes through apiFetch(), which sends it via the CORS proxy
 * (api/proxy.js) when one is configured:
 *   npm run dev      → no proxy by default, same as GitHub Pages (opt in: VITE_API_PROXY=/api/proxy)
 *   Vercel build     → /api/proxy (serverless function)
 *   GitHub Pages     → no proxy (static hosting can't run one): direct calls
 *   Node scripts/tests → direct calls
 */
export const API_PROXY = import.meta.env?.VITE_API_PROXY || '';

/** The URL actually requested for a target service URL. */
export function apiUrl(url) {
  return API_PROXY ? `${API_PROXY}?url=${encodeURIComponent(url)}` : url;
}

/** fetch() for government APIs: same arguments and result as fetch, routed via the proxy. */
export function apiFetch(url, init) {
  return fetch(apiUrl(url), init);
}
