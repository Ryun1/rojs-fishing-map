# UI Rewrite Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the single-file ES5 app with a Vite + Svelte 5 + TypeScript app, organised map-first as the spec lays out, on top of a typed engine whose outputs match today's code exactly.

**Architecture:** Three phases.
- **Phase A** ports the engine from `index.html` into pure TypeScript modules under `src/engine/`, with no DOM access and no global state. A golden master captured from the running legacy app proves the outputs are identical.
- **Phase B** builds the Svelte UI under `src/ui/` on a single rune-based store. It starts at a mock-up checkpoint the owner must approve.
- **Phase C** adds the generated PWA service worker and cuts over: the legacy `index.html` and `sw.js` are deleted, and `app.html` becomes `index.html`.

Until the cutover the legacy app keeps shipping unchanged.

**Tech Stack:**
- Vite 6, Svelte 5 (runes), TypeScript 5 (strict)
- Vitest 3 for the engine and store
- `@playwright/test` for screens
- `vite-plugin-pwa` (Workbox `generateSW`)
- `@fontsource/barlow-condensed`, `@fontsource/ibm-plex-sans`, `@fontsource/ibm-plex-mono`
- Node 24 (installed)

**Spec:** `docs/superpowers/specs/2026-11-29-ui-rewrite-design.md`. Read sections 2, 3 and 5 before starting. The engine behaviour it preserves is in `docs/superpowers/specs/2026-11-22-spot-forecast-design.md` 7.4 to 7.7.

## Global Constraints

- **Engine port:** no behaviour change. Every reason string, rounding and threshold stays byte-identical to the legacy `index.html`. The golden tests (Task 2) are the arbiter.
- **Engine purity:** `src/engine/**` imports nothing from `src/ui/**`, never touches `document`, `window` or `localStorage`, and reads no module-level mutable state. The single exception is `src/engine/live.ts`, which takes `fetch` and `Storage` as parameters.
- **Data and images stay put:** `data/spots.json`, `data/species.json` and `data/sst-normal.json` are imported as JSON modules, not moved. `img/*.jpg` is imported via `new URL('../../img/<id>.jpg', import.meta.url)`.
- **localStorage keys stay:** `pico-live-v1`, `pico-warn-v1`, `pico-prefs-v1`. Saved data is kept for 7 days (`KEEP_MS = 7 * 864e5`). Prefs gain a `theme` field (`'system' | 'light' | 'dark'`). Unknown or missing values fall back to the defaults.
- **Theme tokens:** keep exactly today's names and values (`index.html:8-33`) in `src/ui/theme.css`, on `:root`, with both dark blocks (`prefers-color-scheme` guarded by `:root:not([data-theme="light"])`, and `:root[data-theme="dark"]`).
- **Copy:** plain words, British spelling, sentence case, no exclamation marks. Wind in Beaufort (`F5`). Times in Azores local `HH:MM`. Labels stay: Good / Fair / Poor / Unsafe for fishability; Likely (70+) / Possible (45–69) / Unlikely for fish.
- **Colour:** green, amber and red mean fishability only. Teal (`--accent`) means fish likelihood.
- **Layout:** works at 360 px wide with no horizontal page scroll. Touch targets are at least 44 px. All motion sits behind `@media (prefers-reduced-motion: no-preference)`.
- **Missing forecasts:** never filled. If there is no forecast for a moment, there's no rating (`spotCond(...).rating === null`).
- **Style:** TypeScript strict. No `any` in `src/engine`. ES modules only. Prettier defaults (2 spaces, single quotes).
- **Commits:** one per task minimum. Commit messages are plain sentences in the style of the existing log. Until Task 16, any commit that touches legacy shipped files still bumps `CACHE` in `sw.js`.

## Review Focus

1. **A phone with the legacy app installed.** Its old cache-first `sw.js` (`pico-fc-v34`) must be replaced, and the old caches deleted on the new app's first start. After one reload the user must see the new app, not a stale `index.html`. Tested in Task 16.
2. **A forecast saved by the legacy app** (`pico-live-v1` / `pico-warn-v1` in localStorage, written by v34). The new app must restore it and rate spots offline without refetching. Tested in Task 7 and Task 16.
3. **A phone whose time zone isn't the Azores** (the owner in the UK, or a traveller). Every time shown and picked is Azores local time. Tested in Task 9 (Playwright `timezoneId: 'Europe/London'` and `'America/New_York'`).
4. **Clock-change days** (25 h on 2026-10-25, 23 h on 2027-03-28). The scrubber and timeline have 50 or 46 half-hours, the day strip still shows 7 days, and the labels don't skip or repeat wrongly. Tested in Task 6 and Task 10.
5. **No forecast at all** (first launch offline, or a window past the forecast's end). There are no ratings anywhere, fish are ranked by season, and the copy says why. Nothing crashes or shows `NaN`. Tested in Task 6, Task 11 and Task 12.

---

## File structure

```
package.json, package-lock.json, vite.config.ts, tsconfig.json, svelte.config.js, playwright.config.ts
app.html                      new entry (becomes index.html in Task 16)
src/engine/
  types.ts                    Spot, Species, Limits, When, Live, Warning, Raw, Cond, Rating, Score, CondCtx, ManualValues, …
  data.ts                     typed imports of data/*.json: SPOTS, SPECIES, LIMITS, SSTN
  time.ts                     azParts, azOffsetMin, whenAt, whenLocal, localMidnight, hm, hmLocal, fmtWhen, pad
  sky.ts                      sunTimes, moonInfo, phaseOf
  tide.ts                     TIDE START…END block, tideCalc, tideExtremes, tideAt (memoised)
  geo.ts                      km, angDiff, sectorDist, exposure, windRel, compass16, bft, bftKmh, F, mapXY
  conditions.ts               rawFor, activeWarnings, spotCond, condSummary
  rating.ts                   LEVELS, limitsFor, rate
  species.ts                  steepOf, sstNormal, ctxFor, scoreFor, whyOf, labelOf, seasonLevel, peakText, rankAt
  forecast.ts                 windowSamples, noForecast, spotWindow, rankSpots, dayTimeline, stretches, nextStretch, weekData, summary, fishWeek, bestPerFish
  live.ts                     fetchLive, fetchWarnings, save/restore live, warn and prefs, statusText
src/ui/
  main.ts, App.svelte, theme.css, router.svelte.ts, store.svelte.ts, a11y.ts
  components/  TimeBar, DayStrip, Scrubber, MapView, Verdict, SpotCard, Badge, FishRow, Timeline, WeekGrid, SeasonSpark, TabBar, Banner
  screens/     Home, Spot, FishList, FishDetail, Week, About
tests/engine/*.test.ts        Vitest
tests/golden/*.json           captured from the legacy app (Task 2)
tests/e2e/*.spec.ts           Playwright; tests/e2e/fixtures.ts builds the network fixtures
tools/golden.mjs              captures the golden master from the legacy app (deleted in Task 16)
.github/workflows/deploy.yml  Task 16
```

## Legacy test mapping

Each of the 70 tests in `tests/forecast.test.js` is ported to the task listed below, or dropped where noted.

| Legacy tests (by name) | New home |
|---|---|
| whenAt matches readWhen, whenAt across DST | Task 3 `time.test.ts` |
| normal on day 366, normal follows the year, steepness, species fields, every fish can reach Possible, rare fish rank lower out of season, veja at night, habitat, temperature only counts from 1 degree, missing sea temperature, unsafe cap, score range, evidence in reasons, fish scores use their own words, time-of-day reasons read naturally, fallback reason only for strong scores, no forecast ranks by base and season, what-if without a sea temperature still rates | Task 5 `species.test.ts` |
| fixture feeds spotCond, manual mode, typed values still rate the spots, restored red warning makes every spot unsafe | Task 4 `conditions.test.ts` |
| ranks by fishability then score, worst half hour wins, picked species, partial window, window across midnight, all unsafe, timeline (6 tests), flat scores say so, all-day stretch reads All day, best times keeps stretches with a fish picked, summary names the best spot, week view 7×5, best spot for each fish leaves out Poor and Unsafe | Task 6 `forecast.test.ts` |
| bad saved fish, status fresh/old, saved warnings restore/dropped, explicit failed load switches back, auto load keeps manual | Task 7 `live.test.ts` |
| stale class, tabs show one panel at a time, focus survives a re-render | Task 9 e2e |
| following now hides the Now button | Task 10 e2e |
| no forecast means no ratings anywhere, typed values rate the spots with a banner, warnings note, ranked row press keeps focus | Task 11 e2e |
| best times renders strip and bars, best times note names the picked fish, arrow keys on timeline, tapping a fish shows its breakdown, breakdown shows evidence, sea line says normal, conditions row adds up, past the forecast end the spot views show no data | Task 12 e2e |
| tapping a week box, week view says when typed values are in use | Task 14 e2e |
| clear what-if, how-to has no temperature gate | Task 15 e2e |
| no moon selector, example values are not a forecast, example values show no data | Dropped: the moon selector and `src: 'example'` no longer exist. `Raw.src` is `'live' \| 'manual'`. |

---

## Phase A: toolchain and engine

### Task 1: Scaffold the toolchain beside the legacy app

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `svelte.config.js`, `playwright.config.ts`, `app.html`, `src/ui/main.ts`, `src/ui/App.svelte`, `tests/engine/smoke.test.ts`, `tests/e2e/smoke.spec.ts`
- Modify: `.gitignore` (add `dist/`, `test-results/`, `playwright-report/`)

**Interfaces:**
- Produces these npm scripts:
  - `dev`: `vite`
  - `build`: `vite build`
  - `preview`: `vite preview --port 4173`
  - `test`: `vitest run`
  - `e2e`: `playwright test`
  - `check`: `svelte-check`
- `vite.config.ts`:
  - `build.rollupOptions.input = { app: 'app.html' }`, so the legacy `index.html` isn't built.
  - `base: './'`
  - Vitest `test.include = ['tests/engine/**/*.test.ts']`
- `playwright.config.ts`:
  - `webServer`: `npm run build && npm run preview`, on port 4173
  - `use.baseURL = 'http://localhost:4173/app.html'`
  - one project with a 390×844 viewport, `timezoneId: 'Atlantic/Azores'`

- [ ] **Step 1:** `npm init -y`, then install the dev dependencies (`vite`, `svelte`, `@sveltejs/vite-plugin-svelte`, `typescript`, `svelte-check`, `vitest`, `@playwright/test`, `vite-plugin-pwa`, and the three `@fontsource` packages). Run `npx playwright install chromium`.
- [ ] **Step 2:** Write `tests/engine/smoke.test.ts`, asserting `1 + 1 === 2`. Write `tests/e2e/smoke.spec.ts`, asserting the page has heading text `Pico Fishing Forecast`.
- [ ] **Step 3:** `App.svelte` renders `<h1>Pico Fishing Forecast</h1>`.
- [ ] **Step 4:** Run `npm test && npm run e2e && npm run check`. Expected: all pass, with 0 svelte-check errors.
- [ ] **Step 5:** Confirm `python3 -m http.server 8000` still serves the legacy app unchanged.
- [ ] **Step 6:** Commit: "Add the Vite, Svelte and TypeScript toolchain beside the current app".

### Task 2: Capture the golden master from the legacy app

**Files:**
- Create: `tools/golden.mjs`, `tests/golden/cond.json`, `tests/golden/score.json`, `tests/golden/forecast.json`
- Modify: none. The legacy app already exposes `window.pico` and `window.picoTest` under `?test`.

**Interfaces:**
- Produces golden JSON files keyed by case name. Tasks 3 to 6 import them.

**Steps:**

- [ ] **Step 1:** Write `tools/golden.mjs`, a Playwright script run with `node tools/golden.mjs`. It:
  1. serves the repo with `python3 -m http.server 8137`
  2. opens `/?test` and waits for `window.picoTestResult`
  3. then, for each fixture below, sets `pico.state.live = picoTest.liveFixture(...)` and `pico.state.source = 'live'`, and records the outputs.

  Fixtures:
  - `calm` (wave 0.2 m)
  - `mid` (wave 1.0 m from 315, wind 30 km/h from 225, gust 45)
  - `rough` (wave 2.5 m from 315, wind 50 km/h from 0, gust 70)
  - `long` (wave 1.6 m at 14 s)

  Each fixture runs at 48 hourly steps from `Date.UTC(2026, 10, 24, 0)`. Also capture `mid` with `pico.state.warn = [{ awarenessLevelID: 'yellow', awarenessTypeName: 'Agitação Marítima', idAreaAviso: 'ACE', startTime: '2026-11-24T00:00:00', endTime: '2026-11-26T00:00:00' }]`.

  Outputs, per fixture:
  - `spotCond`, for all 5 spots at 6 times: 00:30, 06:00, 07:45, 12:00, 18:30 and 23:30 UTC on 2026-11-24. Strip `sun` floats to 6 decimal places.
  - `scoreFor`, for every species at each spot and each of those times, via `pico.ctxFor`.
  - `rankSpots(utc, len, fish)` for len 1, 3 and 6, with fish `''`, `'sargo'` and `'veja'`.
  - `dayTimeline` for each spot on 2026-11-24, with fish `''` and `'barracuda'`.
  - `nextStretch`.
  - `weekData()` (time frozen via `page.clock.setFixedTime(Date.UTC(2026, 10, 24, 9))`).
  - The `#summary` text and `#besttimes` text, from `pico.renderSummary` and `pico.renderBest`.

  Also capture `tideAt`-equivalent outputs through `spotCond(...).tide` on the clock-change dates 2026-10-25 and 2027-03-28, every 30 min.
- [ ] **Step 2:** Run it. Expected: three JSON files, each with at least 4 fixture keys and no `null` where the legacy app rates the spot.
- [ ] **Step 3:** Commit: "Capture the current engine's outputs as a golden master".

### Task 3: Engine types, data, time, sky, geo and tide

**Files:**
- Create: `src/engine/types.ts`, `data.ts`, `time.ts`, `sky.ts`, `geo.ts`, `tide.ts`
- Test: `tests/engine/time.test.ts`, `tests/engine/tide.test.ts`

**Interfaces:**
- Produces:
  - `type When = { y: number; month: number; d: number; t: number; utc: number; local: string }` (the same shape as legacy `readWhen`)
  - `whenAt(utcMs: number): When`
  - `whenLocal(date: string /*YYYY-MM-DD*/, time: string /*HH:MM*/): When` (legacy `readWhen` without the DOM)
  - `localMidnight(y, month, d): number`
  - `azParts(d: Date): { year, month, day, hour, minute, second }`
  - `hm(mins: number): string`
  - `hmLocal(ms: number): string`
  - `fmtWhen(w: When, withYear?: boolean): string`
  - `sunTimes(y, m, d, lat, lon): { rise: number; set: number }` (minutes after local midnight)
  - `moonInfo(y, m, d): string`
  - `phaseOf(t: number, rise: number, set: number): 'dawn' | 'day' | 'dusk' | 'night'`
  - `tideAt(utc: number, lagMin: number): Tide | null`, where `Tide = { state: 'rising' | 'falling' | 'high' | 'low'; next: { high: {t, h} | null; low: {t, h} | null }; level: number }`
  - `tideExtremes(fromMs, toMs): { t: number; h: number; high: boolean }[]`
  - From `geo.ts`, the legacy signatures with typed parameters
  - `SPOTS: Spot[]`, `SPECIES: Species[]`, `LIMITS: Limits`, `SSTN: number[]`. Model the `Spot` and `Species` types on the fields in `data/spots.json` and `data/species.json`.

**Steps:**

- [ ] **Step 1:** Port the tests:
  - "whenAt matches readWhen": `whenLocal('2026-11-24', '07:30')` deep-equals `whenAt(whenLocal(...).utc)`.
  - "whenAt across DST": `whenAt(Date.UTC(2026, 9, 25, 0, 30)).local === '2026-10-25T00:30'` and `...2, 30)).local === '2026-10-25T01:30'`.
  - Tide golden: for every clock-change case in `tests/golden/cond.json`, `tideAt(utc, spot.tideLag)` deep-equals the captured `tide`.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL (modules missing).
- [ ] **Step 3:** Port each function from `index.html` (`time`: 457–469, 568–569, 903; `sky`: 469–490, 498; `geo`: 491–497, 691–722; `tide`: the whole `TIDE START`…`TIDE END` block, with its comment block kept verbatim). Then memoise `tideExtremes` inside `tideAt`:
  - cache key: `Math.floor(m / 21600000)`
  - computed span: `[bucketStart − 14 h, bucketStart + 6 h + 26 h]`
  - store: an LRU `Map` with at most 64 entries

  Golden equality must still hold.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: "Port time, sun, moon, geometry and tide to typed engine modules".

### Task 4: Conditions and rating

**Files:**
- Create: `src/engine/conditions.ts`, `src/engine/rating.ts`
- Test: `tests/engine/conditions.test.ts`, `tests/engine/fixtures.ts` (a TypeScript port of `liveFixture`)

**Interfaces:**
- Consumes: Task 3.
- Produces:
  - `type Live = { at: number; m: MarineHourly[]; w: WeatherHourly[] }` (the shape of `pico-live-v1`)
  - `type Warning = { awarenessLevelID: string; awarenessTypeName: string; idAreaAviso: string; startTime: string; endTime: string }`
  - `type ManualValues = { sst: number | null; waveH: number | null; waveDir: number; wavePer: number | null; windF: number /*Beaufort 0–12*/; windDir: number }`
  - `type CondCtx = { source: 'live' | 'manual'; live: Live | null; manual: ManualValues | null; warnings: Warning[]; gps: { lat: number; lon: number } | null }`
  - `rawFor(spot, i, utc, ctx): Raw | null`
  - `activeWarnings(warnings, when): Warning[]`
  - `spotCond(spot, i, when, ctx, opt?: { noTide?: boolean }): Cond`
  - `rate(spot, c, warns): Rating`, where `Rating = { level: 0 | 1 | 2 | 3; label; why: string[]; ok: string }`
  - `condSummary(c): string`
  - `LEVELS`

**Steps:**

- [ ] **Step 1:** Write the tests:
  - The golden master: every `cond.json` case deep-equals `spotCond(...)`.
  - "manual mode": with `source: 'manual'` and `manual = { sst: 19, waveH: 1.8, waveDir: 315, wavePer: 10, windF: 4, windDir: 270 }`, `rawFor` gives `src: 'manual'` and `wind === bftKmh(4)`.
  - "no forecast": with `live: null` and `source: 'live'`, `spotCond(...).rating === null`, and `tide` and `sun` are still present.
  - "red warning": a red `Agitação Marítima` warning makes every spot `level === 3`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Port `rawFor`, `activeWarnings`, `spotCond`, `rate`, `limitsFor` and `condSummary` (`index.html:724-842`). Replace every `state.*`, `num(id)` and `$(id).value` read with `ctx` fields.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: "Port conditions and fishability rating with explicit context instead of page state".

### Task 5: Species scoring

**Files:**
- Create: `src/engine/species.ts`
- Test: `tests/engine/species.test.ts`

**Interfaces:**
- Consumes: Tasks 3 and 4.
- Produces:
  - `ctxFor(when, c: Cond, tideOverride?: TideState | null): ScoreCtx` (`tideOverride` replaces legacy `state.tideAuto` / `#f-tide`)
  - `scoreFor(sp, spot, sc: ScoreCtx): Score`, where `Score = { score; why; f; fit; adj; anom; capped }`
  - `labelOf(score): ['lk0' | 'lk1' | 'lk2', 'Unlikely' | 'Possible' | 'Likely']`
  - `seasonLevel(v)`, `peakText(sp)`, `sstNormal(y, month, d)`, `steepOf(spot)`
  - `rankAt(spot, c, when, tideOverride?): { sp: Species; r: Score }[]` (the legacy `rankAt`, including season-only ranking when `c.rating === null`)
  - `factorRows(r: Score, month, sp): { key: string; label: string; value: number; evidence: string }[]`. This is the data behind the legacy `factorsHtml`, without the HTML.

**Steps:**

- [ ] **Step 1:** Port the 18 species tests listed in the mapping table as Vitest cases, using the same assertions and values as `tests/forecast.test.js:513-656`. Add golden equality for `score.json`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Port `index.html:506-566`, `653-668`, `960-966`, `1197-1214`.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: "Port species scoring and its reasons".

### Task 6: Forecast: windows, timelines, week, summary, fish week

**Files:**
- Create: `src/engine/forecast.ts`
- Test: `tests/engine/forecast.test.ts`

**Interfaces:**
- Consumes: Tasks 3 to 5.
- Produces:
  - `spotWindow(spot, i, fromUtc, hours, fishId, ctx): WindowResult` (legacy fields)
  - `rankSpots(fromUtc, hours, fishId, ctx): (WindowResult & { spot; i })[]`
  - `dayTimeline(spot, i, y, month, d, fishId, ctx): Cell[]`, where `Cell = { utc; t; level: number | null; score: number | null }`
  - `stretches(tl: Cell[], fishId): { from: number; to: number; level; label: string }[]`. These are the labelled stretches legacy `renderBest` prints. Extract that logic from `index.html:1035-1113`, including "All day" and the flat-score wording.
  - `nextStretch(spot, i, when, ctx): string`
  - `weekData(ctx, nowMs): WeekDay[]`, where `WeekDay = { y; m; d; date; k; row: (number | null)[][] /*spot × SLOTS*/ }`. Memoise on `live.at`, the warnings, the local day and the GPS position, as legacy does.
  - `summary(when, conds, ctx, followNow): Summary`. This is the structured data behind `renderSummary`: `{ kind: 'none' | 'unsafe' | 'best'; spot?; level?; top?: { sp; score }; rest?: string; why?: string }`.
  - `bestPerFish(conds, when, ctx): { sp; spot | null; level; score }[]`
  - `fishWeek(fishId, ctx, nowMs): { date; best: { spot; utc; score; level } | null }[]`. For each of the 7 days and each spot, take the half hours from 05:00 to 23:00 local. The result is the highest score among non-Unsafe half hours that have a forecast.

**Steps:**

- [ ] **Step 1:** Port the forecast tests from the mapping table (`tests/forecast.test.js:65-323`, 436–464), plus golden equality for `forecast.json` and the summary and best-times text (compare the strings built from `summary` and `stretches` the same way the UI will build them).
  - New test, "fishWeek": with a `calm` fixture covering 7 days, `fishWeek('sargo', ...)` has 7 entries, each with `best.level <= 2`. With a fixture where every hour is Unsafe, every `best` is `null`.
  - New test, "clock change": `dayTimeline` on 2026-10-25 has 50 cells, and on 2027-03-28 has 46.
  - New test, "perf": `fishWeek` on a 7-day fixture finishes in under 300 ms in Vitest (`performance.now()`).
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Port `index.html:979-1034`, 1035–1113 (the logic only), 1229–1350. Write `fishWeek`.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: "Port window ranking, timelines, week view and summary, and add each fish's best week".

### Task 7: Live data, saving and status

**Files:**
- Create: `src/engine/live.ts`
- Test: `tests/engine/live.test.ts`

**Interfaces:**
- Produces:
  - `fetchLive(spots, f: typeof fetch): Promise<Live>`. The URLs are byte-identical to legacy `loadLive`.
  - `fetchWarnings(f): Promise<Warning[]>`. Filtered to `idAreaAviso === 'ACE'`.
  - `saveLive(s: Storage, live)` / `restoreLive(s, spotCount, nowMs): Live | null`. Kept for 7 days, and the spot count must match.
  - `saveWarn` / `restoreWarn(s, nowMs): { list; at } | null`
  - `type Prefs = { fish: string; len: 1 | 2 | 3 | 4 | 6; theme: 'system' | 'light' | 'dark' }`
  - `loadPrefs(s, speciesIds): Prefs`, falling back to `{ fish: '', len: 3, theme: 'system' }` field by field
  - `savePrefs(s, p)`
  - `statusText(source: 'live' | 'manual' | 'none', liveAt, nowMs, loading: boolean): { text: string; stale: boolean }`. The copy comes from `index.html:1402-1411`; `stale` is true when the source is live and the forecast is 24 h old or more (`index.html:1416`)

**Steps:**

- [ ] **Step 1:** Port the tests:
  - bad saved fish, status fresh, status old, saved warnings restore, saved warnings dropped after 7 days or when malformed
  - "legacy saved data restores": a `pico-live-v1` value in the exact v34 format (build one from the fixture) gives back the same `Live`
  - "fetch URLs unchanged": a stub `fetch` records URLs equal to the strings in `index.html:1438-1443`
  - "failed fetch rejects without touching storage"
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Use an in-memory `Storage` stub in the tests.
- [ ] **Step 4:** Run. Expected: PASS. Then run `npm test` in full: all engine tests pass.
- [ ] **Step 5:** Commit: "Port forecast loading, saving and status to the engine".

---

## Phase B: UI

### Task 8: Mock-up checkpoint (owner approval gate)

**Files:**
- Create: `docs/superpowers/specs/2026-11-29-ui-mockup.html` (a static HTML page with realistic content, built with the real tokens)

**Steps:**

- [ ] **Step 1:** Mock up Home (spec 3.1) and Spot (3.2) at 390 px. Show both themes and one "no forecast" state. Use real spot names, fish photos (`../../../img/*.jpg`) and plausible numbers taken from the golden `mid` fixture.
- [ ] **Step 2:** Publish it as a private Artifact. Ask the owner to approve, or to list changes. **Stop here until the owner approves.** Record any changes in spec section 3 before Task 9.
- [ ] **Step 3:** Commit: "Mock up the new home and spot screens".

### Task 9: App shell, store, router, theme and tab bar

**Files:**
- Create: `src/ui/theme.css`, `store.svelte.ts`, `router.svelte.ts`, `a11y.ts`, `components/TabBar.svelte`, `components/Banner.svelte`
- Modify: `App.svelte`, `main.ts`
- Test: `tests/e2e/fixtures.ts`, `tests/e2e/shell.spec.ts`

**Interfaces:**
- Produces `store.svelte.ts`. This is the single source of state, exported as `app` (a `$state` object) plus functions.
  - `app` fields:
    - `when: number` (UTC ms, half-hour aligned when set by the scrubber)
    - `followNow: boolean`
    - `len: 1 | 2 | 3 | 4 | 6`
    - `fish: string`
    - `spot: string`
    - `source: 'live' | 'manual'`
    - `manual: ManualValues`, defaulting to `{ sst: 19, waveH: 1.8, waveDir: 315, wavePer: 10, windF: 4, windDir: 270 }`
    - `tideOverride: TideState | null`
    - `live: Live | null`
    - `warn: Warning[] | null`
    - `warnAt: number | null`
    - `loading: boolean`
    - `loadMsg: string | null`
    - `gps: { lat; lon } | null`
    - `theme`
  - Functions:
    - `condCtx(): CondCtx`
    - `setWhen(utc, follow = false)`
    - `setNow()`
    - `refresh(explicit: boolean): Promise<void>`. This ports `loadLive`, including its three failure messages.
    - `useManual()` / `useForecast()`
    - `boot()`: restores data, deletes `caches` keys starting `pico-fc-`, starts the 20 s now-tick and the `visibilitychange` refresh when the forecast is over 3 h old, and fetches if online.
  - Derived getters:
    - `conds` (all spots at `when`)
    - `ranked` (`rankSpots(app.when, app.len, app.fish, ctx)`)
    - `week`
- `router.svelte.ts`: `route` (`$state` holding `{ name: 'home' | 'spot' | 'fish' | 'week' | 'about'; id?: string }`), parsed from `location.hash`, plus `go(path: string)`. Back is handled by the browser.
- `a11y.ts`:
  - `announce(text)`, which writes to a polite live region
  - `roving(node, { items: string; cols: number })`, a Svelte action that ports legacy `rove()` (`index.html:1491-1502`)
- `tests/e2e/fixtures.ts`:
  - `mockNetwork(page, kind: 'calm' | 'mid' | 'rough' | 'offline', warnings?: Warning[])`. Uses `page.route` for `marine-api.open-meteo.com`, `api.open-meteo.com` and `api.ipma.pt`, and serves hourly data shaped like the Open-Meteo responses, generated from `tests/engine/fixtures.ts`.
  - `freeze(page, iso)`, using `page.clock.install({ time })`.

**Steps:**

- [ ] **Step 1:** Write `shell.spec.ts`:
  - **Tabs:** the 4 tabs have `role="tab"`, and clicking each shows only its screen and sets the hash.
  - **Status pill:** reads "Forecast loaded HH:MM" when the forecast is under 90 min old, and "Forecast from Mon 10:00, 30 h old" with class `stale` when it is 24 h old or more (the same rules as legacy `statusText` and `setStatus`).
  - **Theme:**
    - In About, set Dark: `html[data-theme="dark"]` is applied and survives a reload.
    - With System, the page follows the colour scheme of the Playwright context.
  - **Time zones:** with `timezoneId` set to `'Europe/London'` and to `'America/New_York'`, and the clock frozen at `2026-11-24T10:00:00Z`, the time bar shows `10:00` (Azores is UTC+0 in November). Repeat on 2026-07-01T10:00Z, where it shows `09:00`.
  - **Focus kept:** focus survives a store change. Focus a ranked card, call `refresh`, and `document.activeElement` keeps the same `data-key`.
- [ ] **Step 2:** Run `npm run e2e`. Expected: FAIL.
- [ ] **Step 3:** Implement. Put the tokens from `index.html:8-33` into `theme.css` verbatim, and import the fonts through `@fontsource`. Copy the tab bar icons from `index.html:420-424`.
- [ ] **Step 4:** Run `npm run e2e && npm run check`. Expected: PASS.
- [ ] **Step 5:** Commit: "Add the app shell: store, routes, tabs, theme and status".

### Task 10: Time bar (day strip, scrubber, quick buttons)

**Files:**
- Create: `components/TimeBar.svelte`, `DayStrip.svelte`, `Scrubber.svelte`
- Test: `tests/e2e/timebar.spec.ts`

**Interfaces:**
- Consumes: the store and `weekData`, `dayTimeline`, `tideExtremes`, `sunTimes`.
- `Scrubber`:
  - Props: `{ cells: Cell[]; value: number; onchange(utc) }`.
  - Draws the dark shading, the tide curve (polyline) and the Now line, using the same visual vocabulary as the legacy `.scrub`.
  - Has `role="slider"` with `aria-valuetext` like "Tue 24 Nov 07:30, Fair".
  - Keys: arrows move ±30 min, PageUp/PageDown move ±3 h, and Home/End jump to the start or end of the day.
  - Pointer drag updates `app.when` on every half-hour boundary crossed, with no full-app rerender jank. Budget: under 16 ms per step on the `mid` fixture, measured in the test with `performance.now()` around 20 synthetic steps.
- `DayStrip`: 7 buttons using the roving action. Each has a three-segment worst-level bar from `week`, for the best spot per part of the day.
- Quick buttons:
  - Now: shown only when `!followNow`
  - Dawn: sunrise − 1 h, `len` = 3
  - Dusk: sunset − 2 h, `len` = 3
  - Popover: Length (1, 2, 3, 4, 6 h) and Fish for. Saved to prefs.

**Steps:**

- [ ] **Step 1:** Write the tests:
  - following now hides Now until the time changes (legacy test at `tests/forecast.test.js:479`)
  - arrow keys move the time by 30 min
  - tapping a day chip keeps the time of day
  - 2026-10-25 has 50 steps and the labels run 00:00, 00:30, 01:00, 01:00, 01:30…
  - Dawn on 2026-11-24 at Madalena sets 06:51 (sunrise 07:51 − 1 h, matching the legacy app)
  - the Fish-for choice survives a reload
  - the drag performance budget above
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: "Add the time bar: day strip, scrubber, now, dawn and dusk".

### Task 11: Home: map, verdict and ranked spot cards

**Files:**
- Create: `components/MapView.svelte`, `Verdict.svelte`, `SpotCard.svelte`, `Badge.svelte`, `screens/Home.svelte`
- Create: `src/ui/map-paths.ts`. Move the island `<path d>` strings and the viewBox (`index.html:330-340`) here unchanged. Update `tools/map.md` to say so.
- Test: `tests/e2e/home.spec.ts`

**Interfaces:**
- `MapView`:
  - Props: `{ conds: Cond[]; ranked; selected: string; gps; onpick(id) }`.
  - Marker shapes come from legacy `SHAPES` (`index.html:834-841`), and map positions from `mapXY`.
  - Marker fill cross-fades between levels.
  - Markers are focusable buttons with labels like "Madalena, Fair".
  - The legend and the OpenStreetMap credit stay.
- `Verdict`: renders `summary(...)` with the same copy as legacy `renderSummary` (`index.html:1266-1300`), plus the warning banner (`renderWarnBanner`), the warning note and the manual-values banner.
- `SpotCard`: rank, name, badge, best fish line and worst reason (legacy `renderRanked`, `index.html:1120-1139`). Tapping it calls `go('/spot/' + id)`.

**Steps:**

- [ ] **Step 1:** Write the tests:
  - With `mockNetwork('mid')` and the clock at `2026-11-24T10:00Z`, the verdict text equals the golden summary string for that case, and there are 5 cards in golden `rankSpots` order.
  - The map has 5 markers whose shape classes match the card badges.
  - `offline` with nothing saved shows no badges, and the verdict says there's no forecast (legacy test at `tests/forecast.test.js:396`).
  - Typed values show the "Using your own conditions" banner (legacy test at `tests/forecast.test.js:405`).
  - The warnings note appears with a yellow warning fixture (legacy test at `tests/forecast.test.js:237`).
  - Pressing Enter on a card opens `#/spot/<id>`, and Back returns focus to that card (adapted from the legacy test at `tests/forecast.test.js:334`).
  - No horizontal scroll at 360 px: `document.documentElement.scrollWidth <= 360`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. At widths of 900 px or more, put the map and the list side by side with CSS grid.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: "Build the map-first home screen".

### Task 12: Spot screen

**Files:**
- Create: `screens/Spot.svelte`, `components/FishRow.svelte`, `components/Timeline.svelte`
- Test: `tests/e2e/spot.spec.ts`

**Interfaces:**
- `Spot` reads `route.id`. An unknown id redirects to `#/`.
- Sections, in this order: header (with an "open in Maps" link, as legacy `detailHtml` builds it), conditions grid, why this rating, likely fish, through the day, then More (spot notes and "Limits used here").
- Copy is identical to legacy `detailHtml` (`index.html:910-941`) and `renderBest` (1035–1118). Build it from `stretches()`.
- `FishRow`:
  - Photo, or the moray SVG (port `FISH.moray` and `fishSvg`).
  - Score, `labelOf` and the why line.
  - An expandable breakdown from `factorRows`. Its open state is kept in the store per fish id.
- `Timeline`: reuses `Scrubber` with bars of the selected fish's scores, plus the tide event list. Changing it sets `app.when`.
- Screen transition: slide in over 200 ms, with no motion under reduced-motion.

**Steps:**

- [ ] **Step 1:** Port the legacy tests at `tests/forecast.test.js` lines 182, 323, 425, 487, 615, 624, 630 and 283 as Playwright cases against `#/spot/madalena`, with the same assertions on visible text. Add these:
  - "back button pops to home with the time unchanged"
  - "an unknown spot id goes home"
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: "Build the spot screen with conditions, fish and the day timeline".

### Task 13: Fish screens

**Files:**
- Create: `screens/FishList.svelte`, `screens/FishDetail.svelte`, `components/SeasonSpark.svelte`
- Test: `tests/e2e/fish.spec.ts`

**Interfaces:**
- `FishList`: one row per species, showing the photo, name and Portuguese name, the `seasonLevel` for the chosen month, and the best spot with its badge and score from `bestPerFish`. Spots rated Poor or Unsafe are left out, as in the legacy test at `tests/forecast.test.js:447`. Tapping a row goes to `#/fish/<id>`.
- `FishDetail`:
  - `SeasonSpark`: a port of the legacy Seasons sparkline and month chips, with roving keys. Keep the "pinch of salt" caveat and the source line (`index.html:384-389`) verbatim.
  - The 7-day list from `fishWeek`: day, spot, time and score, or "Not fishable" when `best` is null. Tapping a day sets `app.when` and `app.spot`, then opens the Spot screen.

**Steps:**

- [ ] **Step 1:** Write the tests:
  - the list has 7 rows
  - Poor and Unsafe spots never appear as the best spot
  - the detail page for `sargo` shows 12 month bars and 7 day rows
  - tapping a day row lands on `#/spot/<id>` with the time bar showing that day and time
  - the month chips respond to the arrow keys
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Compute `fishWeek` lazily, only for the fish being shown.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: "Build the fish list and each fish's season and best week".

### Task 14: Week screen

**Files:**
- Create: `screens/Week.svelte`, `components/WeekGrid.svelte`
- Test: `tests/e2e/week.spec.ts`

**Interfaces:**
- `WeekGrid` ports legacy `renderWeek` (`index.html:1326-1349`): the table markup, the segment classes `l0` to `l3` and `lx`, the icons, the today highlight, the caption, and the roving keys with `cols` set to the number of spots.
- Tapping a box does what legacy `pickWeek` does (`index.html:1350-1365`), then `go('/spot/' + id)`.

**Steps:**

- [ ] **Step 1:** Port the legacy tests at `tests/forecast.test.js` lines 453, 464 and 474. In the line 464 test, the expected end state is now `#/spot/<id>`, with the time bar on that day and slot start, and `len` equal to the slot length.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: "Build the week screen".

### Task 15: About: what-if, how it works, theme

**Files:**
- Create: `screens/About.svelte`
- Test: `tests/e2e/about.spec.ts`

**Interfaces:**
- What-if form: the same fields, defaults, ranges and wording as `index.html:364-402`, bound to `app.manual` and `app.tideOverride`.
  - "Rate the spots with these values" calls `useManual()` and goes to `#/`.
  - "Use the forecast again" calls `useForecast()`.
  - "Use computed tide" sets `tideOverride = null`.
- How it works: the list from `index.html:405-418`, ported verbatim. The limits line is built from `LIMITS` as the legacy `#limitsline` is.
- Theme: a 3-way segmented control (System, Light, Dark) that writes to prefs.

**Steps:**

- [ ] **Step 1:** Port the legacy tests at `tests/forecast.test.js` lines 355 and 656. Add:
  - Setting a 3.0 m swell and pressing Rate makes Home show the manual banner, and every spot Poor or worse.
  - "Use the forecast again" clears the banner.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: "Build the about screen with what-if values and theme choice".

---

## Phase C: ship

### Task 16: PWA, cutover and deploy

**Files:**
- Modify: `vite.config.ts`. Add `VitePWA`:
  - `registerType: 'autoUpdate'`, `filename: 'sw.js'`
  - `workbox.globPatterns: ['**/*.{js,css,html,png,jpg,woff2,json}']`
  - `runtimeCaching`: `NetworkOnly` for `open-meteo.com` and `ipma.pt`
  - the manifest values from `manifest.webmanifest`
- Delete: the legacy `index.html`, `sw.js`, `manifest.webmanifest`, `tests/forecast.test.js` and `tools/golden.mjs`. The golden JSON stays.
- Rename: `app.html` → `index.html`. Update `rollupOptions.input` and `playwright.config.ts` `baseURL`.
- Move: `icon-192.png` and `icon-512.png` into `public/`.
- Create: `.github/workflows/deploy.yml`. On push to `main` it runs `npm ci && npm test && npm run build`, then `actions/upload-pages-artifact` with `dist`, then `actions/deploy-pages`. **(call: confirm the current host with the owner first.)**
- Modify: `CLAUDE.md`, `README.md`, `tests/README.md` (see Step 4)
- Test: `tests/e2e/pwa.spec.ts`

**Steps:**

- [ ] **Step 1:** Write `pwa.spec.ts`:
  - **Offline:** after the first load with `mockNetwork('mid')`, set `context.setOffline(true)` and reload. Home renders from the saved forecast with ratings, and the fonts load with no failed requests in `page.on('requestfailed')`.
  - **Legacy upgrade:** before the app loads, seed `caches.open('pico-fc-v34')` with one entry, and seed `pico-live-v1` with a v34-format forecast. After boot:
    - `caches.keys()` has no `pico-fc-*` entries
    - Home shows ratings without any network request to open-meteo
  - **Installable:** the manifest link resolves, and its `name` is "Pico Fishing Forecast".
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement the config, the deletions and the rename.
- [ ] **Step 4:** Rewrite `CLAUDE.md`'s rules for the new stack:
  - `npm run dev`; `npm test` (engine); `npm run e2e` (screens).
  - Engine lives in `src/engine`, pure with no DOM. The tide is in `src/engine/tide.ts` between `TIDE START` and `TIDE END`.
  - The data and tools rules are unchanged.
  - The service worker is generated, so there's no `CACHE` bump.
  - The theme tokens rule now points at `src/ui/theme.css`.
  - The photo EXIF rule is unchanged.
  - New features add Vitest or Playwright tests.

  Update `README.md`'s Files and Run sections, and `tests/README.md`, to match.
- [ ] **Step 5:** Run `npm test && npm run e2e && npm run check && npm run build`. Expected: all pass. `dist/` contains `index.html`, `sw.js` and `manifest.webmanifest`.
- [ ] **Step 6:** Manual check: on an Android phone with the legacy app installed, open the deployed URL once, then reopen it from the home screen. The new app shows and keeps the saved forecast. Record the result in the PR description.
- [ ] **Step 7:** Commit: "Switch to the new app, generate the service worker and deploy from a build".
