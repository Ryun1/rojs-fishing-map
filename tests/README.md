# Tests

- `npm test`: Vitest unit tests for the engine (`tests/engine/`) and UI logic (`tests/ui/`). Some compare against `tests/golden/*.json` (outputs captured from the legacy app) or read code out of `tests/legacy/index.html` (the retired single-file app, kept as a frozen fixture and not shipped).
- `npm run e2e -- --workers=1`: Playwright screen tests in `tests/e2e/`. The config builds the app and runs two servers over `dist/`:
  - `vite preview` on port 4173 for the `phone` project (390 × 844, Azores time zone). The service worker is blocked there so `page.route` sees every request; `pwa.spec.ts` turns it back on (offline reload, legacy upgrade, manifest).
  - `tests/e2e/serve-dist.mjs` on port 4174, which serves `dist/` under `/rojs-fishing-map/` as GitHub Pages does, for the `subpath` project (`subpath.spec.ts`). It answers 404 outside the subpath, so an absolute URL in the build fails there.
  If a stale `vite preview` is still running, the tests reuse it and skip the build: stop it first.
- `legacy-upgrade.spec.ts` runs its own server under `/rojs-fishing-map/`: it installs the legacy app (`tests/legacy/index.html` with `tests/legacy/sw.js` and `manifest.webmanifest`, both `git show 2690382:<file>` from the last legacy release with 13 spots, plus the unchanged `data/`, `img/` and icons), lets its worker take control, switches to `dist/` and reloads (at most twice) until the new app shows and the legacy cache is gone.
- `tests/e2e/fixtures.ts` has the helpers: `mockNetwork` (Open-Meteo and IPMA answered from the engine fixtures; pass the browser context instead of the page when a service worker is running), `freeze` (start the clock at a time) and `savedForecast` (a forecast already saved on the phone). Open the app with `?test` to get the store on `window.pico`.
- Performance budget: `timebar.spec.ts` checks that a keyboard step on the time bar takes under 16 ms on average (one 60 Hz frame). On a slow or heavily loaded machine raise it with an environment variable, e.g. `PERF_STEP_MS=40 npm run e2e -- --workers=1`; keep the default for real checks.
- New features add Vitest or Playwright tests.
