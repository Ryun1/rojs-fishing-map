import { defineConfig } from '@playwright/test';

/* Two servers over the same build: `vite preview` at the root for the screen tests, and tests/e2e/serve-dist.mjs, which
   serves dist/ under /rojs-fishing-map/ as GitHub Pages does, for subpath.spec.ts. */
export default defineConfig({
  testDir: 'tests/e2e',
  webServer: [
    { command: 'npm run build && npm run preview', port: 4173, reuseExistingServer: !process.env.CI },
    { command: 'node tests/e2e/serve-dist.mjs 4174', port: 4174, reuseExistingServer: !process.env.CI },
  ],
  use: {
    viewport: { width: 390, height: 844 },
    timezoneId: 'Atlantic/Azores',
  },
  projects: [
    /* The service worker is blocked here so page.route sees every request; pwa.spec.ts turns it back on. */
    { name: 'phone', testIgnore: /subpath\.spec\.ts/, use: { baseURL: 'http://localhost:4173/', serviceWorkers: 'block' } },
    { name: 'subpath', testMatch: /subpath\.spec\.ts/, use: { baseURL: 'http://localhost:4174/rojs-fishing-map/', serviceWorkers: 'allow' } },
  ],
});
