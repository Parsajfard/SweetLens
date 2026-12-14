import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { proxyMiddleware } from './api/proxy.js';

// Where the app is hosted decides two things:
//   GitHub Pages (default): served at https://parsajfard.github.io/SweetLens/ (base must match the
//                 repo name exactly), static only → no proxy, the browser calls the services directly
//   Vercel (VERCEL=1 during its build): served at the domain root, api/proxy.js runs as a function
//   npm run dev: the dev server below answers /api/proxy with the same code as the Vercel function
// VITE_API_PROXY can override the proxy path (empty string = call services directly).
const onVercel = Boolean(process.env.VERCEL);

// Dev-server proxy: /api/proxy?url=… handled by api/proxy.js (same allow-list as production)
function apiProxyDevServer() {
  return {
    name: 'sweetlens-api-proxy',
    configureServer(server) {
      server.middlewares.use('/api/proxy', proxyMiddleware());
    },
  };
}

export default defineConfig(({ command }) => {
  const proxyPath = process.env.VITE_API_PROXY ?? (command === 'serve' || onVercel ? '/api/proxy' : '');
  return {
    // Every runtime asset path uses import.meta.env.BASE_URL, which Vite sets from `base`.
    base: onVercel ? '/' : '/SweetLens/',
    define: {
      'import.meta.env.VITE_API_PROXY': JSON.stringify(proxyPath),
    },
    plugins: [react(), apiProxyDevServer()],
  };
});
