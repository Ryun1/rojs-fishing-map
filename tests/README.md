# Tests

- `npm test`: Vitest unit tests for the engine (`tests/engine/`) and UI logic (`tests/ui/`). Some compare against `tests/golden/*.json` (outputs captured from the legacy app) or read code out of `tests/legacy/index.html` (the retired single-file app, kept as a frozen fixture and not shipped).
- `npm run e2e -- --workers=1`: Playwright screen tests in `tests/e2e/`. The config builds the app and runs two servers over `dist/`:
  - `vite preview` on port 4173 for the `phone` project (390 × 844, Azores time zone). The service worker is blocked there so `page.route` sees every request; `pwa.spec.ts` turns it back on (offline reload, legacy upgrade, manifest).
  - `tests/e2e/serve-dist.mjs` on port 4174, which serves `dist/` under `/rojs-fishing-map/` as GitHub Pages does, for the `subpath` project (`subpath.spec.ts`). It answers 404 outside the subpath, so an absolute URL in the build fails there.
  If a stale `vite preview` is still running, the tests reuse it and skip the build: stop it first.
- `tests/e2e/fixtures.ts` has the helpers: `mockNetwork` (Open-Meteo and IPMA answered from the engine fixtures; pass the browser context instead of the page when a service worker is running), `freeze` (start the clock at a time) and `savedForecast` (a forecast already saved on the phone). Open the app with `?test` to get the store on `window.pico`.
- New features add Vitest or Playwright tests.
