import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Served from GitHub Pages at https://parsajfard.github.io/SweetLens/
// The base must match the repo name exactly (Pages paths are case-sensitive).
// Every runtime asset path uses import.meta.env.BASE_URL, which Vite sets from `base`.
export default defineConfig({
  base: '/SweetLens/',
  plugins: [react()],
});
