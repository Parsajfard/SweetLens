import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { proxyMiddleware } from './api/proxy.js';

// Dev, preview and the GitHub Pages build all behave the same way:
//   - served under /SweetLens/ (must match the repo name exactly – Pages paths are case-sensitive)
//   - the browser calls the government services directly (Pages is static: no proxy exists there)
//
// Opt-in only: VITE_API_PROXY=/api/proxy routes API calls through api/proxy.js
// (Vercel function; `npm run dev` then serves it too). A Vercel build (VERCEL=1) turns it on
// and serves from the domain root. Neither applies to GitHub Pages.
const onVercel = Boolean(process.env.VERCEL);
const proxyPath = process.env.VITE_API_PROXY ?? (onVercel ? '/api/proxy' : '');

function optInApiProxy() {
  return {
    name: 'sweetlens-api-proxy',
    configureServer(server) {
      if (proxyPath) server.middlewares.use(proxyPath, proxyMiddleware());
    },
  };
}

export default defineConfig({
  // Every runtime asset path uses import.meta.env.BASE_URL, which Vite sets from `base`.
  base: onVercel ? '/' : '/SweetLens/',
  // No "serve index.html for any unknown path" fallback: GitHub Pages answers unknown paths
  // with 404, so dev and preview do too. Routing lives in the URL hash, which needs no fallback.
  appType: 'mpa',
  define: {
    'import.meta.env.VITE_API_PROXY': JSON.stringify(proxyPath),
  },
  plugins: [react(), optInApiProxy()],
  server: {
    proxy: {}, // no dev-server proxy: dev must call the APIs exactly like the static Pages site
  },
  preview: {
    // `vite preview` mimics GitHub Pages: dist/ under /SweetLens/, nothing proxied
    // (preview.proxy would otherwise default to server.proxy)
    proxy: {},
    port: 4173,
    strictPort: true,
  },
});
