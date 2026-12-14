import { defineConfig } from '@playwright/test';

// npm run test:e2e                                         → local dev (http://localhost:5173/SweetLens/)
// E2E_BASE_URL=http://localhost:4173/SweetLens/ npm run test:e2e   → production preview
// E2E_BASE_URL=https://parsajfard.github.io/SweetLens/ npm run test:e2e → GitHub Pages
const baseURL = (process.env.E2E_BASE_URL ?? 'http://localhost:5173/SweetLens/').replace(/\/?$/, '/');

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 240_000,
  expect: { timeout: 90_000 },
  workers: 1, // one lot at a time: be gentle with the government services
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL,
    // Uses the installed Google Chrome. Without Chrome: `npx playwright install chromium`
    // and run with E2E_BROWSER=chromium.
    channel: process.env.E2E_BROWSER === 'chromium' ? undefined : 'chrome',
    viewport: { width: 1280, height: 800 },
    trace: 'retain-on-failure',
  },
});
