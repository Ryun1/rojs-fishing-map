# Pico Fishing Forecast: UI rewrite design

Date: 2026-11-29. Status: implemented on the `ui-rewrite` branch (all 16 plan tasks); the owner switches Pages to GitHub Actions and checks the upgrade on a phone before merging. Builds on `2026-11-22-spot-forecast-design.md` (phases 1 to 4 are done).

## 1. Why

The engine is good and the app is accurate. The UI has hit the limits of how it is built:

- **Information architecture.** The Forecast tab is one 5,700 px scroll at 390 px wide, about 7 phone screens, with 9 stacked sections. Five of them (Best spots, This week, Spots, Best times, Best spot for each fish) show the same spot × time × fish data in different ways. The second card is a date-and-time form. The map, which spec 7.2 puts at the top, first appears on screen 3. Opening a spot expands a long detail block in the middle of the page and pushes everything below it down.
- **Drawing model.** Every change calls `render()`, which rebuilds about 12 regions as HTML strings with `innerHTML`. Focus has to be saved and restored by hand (`focusKey` / `restoreFocus`). Animated transitions, drag sheets, smooth scrubbing, and keeping scroll position and open sections across a redraw all fight this model.
- **Code shape.** One 1,650-line ES5 function in `index.html`. The engine reads the DOM (`num('f-wave')`, `$('f-tide').value`) and the global `state`, so it can't be tested or reused on its own.

## 2. Decisions

**(call)** marks a decision the owner hasn't confirmed yet.

1. **Rewrite the UI. Port the engine without changing its behaviour.** Port the tide, conditions, rating, scoring and forecast code function by function into TypeScript modules. Its outputs, including every reason string, stay identical. No model changes in this project.
2. **Add a build step (call).** Vite + Svelte 5 + TypeScript. This retires `CLAUDE.md`'s "no build step, no dependencies" rule. The runtime still has no backend and no API keys.
3. **Keep the data and tools where they are.** `data/*.json` and `img/` stay put, so `tools/season.py` and `tools/sst_normal.py` still write the same files. The app imports the JSON at build time, so the build bundles it and it works offline.
4. **Generate the service worker.** `vite-plugin-pwa` (Workbox) replaces `sw.js` and its hand-maintained `CACHE` / `FILES` lists. On first start, the new app deletes the old `pico-fc-*` caches.
5. **Self-host the fonts** with `@fontsource` packages, so they work offline on first install. Today they come from Google Fonts at runtime.
6. **Use hash routing** (`#/`, `#/spot/madalena`, `#/fish/sargo`, `#/week`, `#/about`). It works on any static host, needs no server rewrites, and the existing tab links already use hashes.
7. **Keep saved data across the upgrade.** The localStorage keys `pico-live-v1`, `pico-warn-v1` and `pico-prefs-v1` keep their names and shapes, so an installed phone keeps its saved forecast and preferences.
8. **Deploy with GitHub Pages via a GitHub Actions workflow that builds `dist/`.** Confirmed by the owner on 2026-11-29. The app must keep working when served from a project subpath (`https://<user>.github.io/rojs-fishing-map/`): relative asset paths (`base: './'`), hash routes, and a service worker and manifest scoped to `./`. At cutover, the repo's Pages source must be set to "GitHub Actions".

## 3. Information architecture

Mock-up approved by the owner on 2026-11-29: https://claude.ai/artifact/YU4ScKRejF1DjtCF6uK6kn (Home light, dark and no-forecast; Spot). Build to it.

One question drives the home screen: **where should I fish, and when?** It covers both "right now on the rocks" and "planning tonight for the week": the time bar defaults to now, and moving it turns the same screen into a planner.

### 3.1 Home (`#/`)

From top to bottom on a phone:

1. **Top bar.** App name, and a status pill showing forecast age or "Your values". Tap the pill to refresh.
2. **Time bar.** Sticky under the top bar.
   - **Day strip:** 7 chips (Today, Mon 30, …). Each chip has a small three-segment fishability bar for the best spot that day (morning, afternoon, evening), taken from the existing week data.
   - **Hour scrubber:** drag or use the arrow keys, in 30-minute steps. It shows dark shading, the tide curve, and a Now marker, just like Best times today.
   - **Quick buttons:** Now, Dawn, Dusk. Plus the window length (1, 2, 3, 4, 6 h) and "Fish for" (Any or one species), both in a compact popover.
3. **Map.** Full width, about 45% of the viewport height. Markers show window fishability, using the same shapes and colours as today. It also shows wind and swell arrows, and the GPS dot. The map updates live as the scrubber moves.
4. **Verdict card.** What the current summary says: the best spot, its badge, the top fish, and the rest of the day. It also carries the warning banner and the "Using your own values" banner.
5. **Ranked spot cards.** Same ranking as today (`rankSpots`). Each card shows rank, name, badge, best fish with score and time, and the worst-condition reason. Tap a card or marker to open the Spot screen.

Gone from Home: the When form, the inline spot detail, Likely species, Best times, Best spot for each fish, and This week. Each of these moves to its own screen, listed below.

### 3.2 Spot (`#/spot/:id`)

Opens as a screen with a slide transition and a back button. It shares the Home time bar, so the time persists across screens.

1. **Header:** spot name, place line, badge, and the "open in Maps" link.
2. **Conditions grid:** Here, Wind, Swell, Tide, Sea. These are the existing `detailHtml` rows.
3. **Why this rating.** The existing reasons list, plus the hazard and restriction note.
4. **Likely fish.** The existing fish rows with an expandable score breakdown (`factorsHtml`).
5. **Through the day.** The existing best-times strip, bars and tide events for this spot. Tapping it sets the shared time.
6. **More, collapsed:** the spot notes and "Limits used here".

### 3.3 Fish (`#/fish`, `#/fish/:id`)

- **List:** each species with a photo, the current-month season level, and its best spot and score at the chosen time. This replaces the "Best spot for each fish" table and folds in the Seasons tab.
- **Detail:**
  - Season curve with a month picker (the existing Seasons sparkline).
  - Best spot and time for each of the 7 days: for each day, the best non-Unsafe half hour across all spots between 05:00 and 23:00.
  - The fish's notes.

### 3.4 Week (`#/week`)

The existing week grid (7 days × 5 spots × 3 parts of the day), full screen. Tapping a box sets the day, time and spot, then opens the Spot screen.

### 3.5 About (`#/about`)

The what-if form (unchanged fields and behaviour), "How the ratings and scores work", sources, and a theme choice (System, Light, Dark). The choice sets `data-theme` on `<html>` and is saved in prefs.

### 3.6 Navigation

A bottom tab bar with 4 tabs: Forecast (Home), Fish, Week, About. The Spot screen is pushed on top of Forecast. The browser back button and the Android back gesture pop it.

## 4. Look and feel

- Keep the current visual language: Barlow Condensed, IBM Plex Sans and Plex Mono, the existing tokens (`--bg`, `--surface`, `--fg`, `--muted`, `--line`, `--accent`, `--good`, `--warn`, `--bad`), and both dark-mode blocks. Green, amber and red mean fishability only. Teal means fish likelihood.
- Motion: screen slides (200 ms), marker and badge colour cross-fades, and the score bars animate their width. Everything is turned off under `prefers-reduced-motion`.
- Touch targets are at least 44 px. Layout works from 360 px wide with no horizontal page scroll. On wide screens (900 px or more), Home puts the map and ranked list side by side.

## 5. Accessibility (must not regress)

These already work today, and each needs a test in the new app:

- roving arrow-key focus on the week grid, scrubber, month bars and map markers
- screen-reader announcement on spot or time change
- focus kept when the view updates
- tablist semantics on the tab bar
- visible `:focus-visible` rings
- reduced motion

## 6. Constraints carried over

- Copy: plain words, British spelling, sentence case, no exclamation marks. Wind in Beaufort forces. Times in Azores local time, `HH:MM`.
- Never fill a missing forecast with made-up values. Never imply a spot is safe.
- Fish photos in `img/` have their EXIF and GPS data stripped.
- No API keys and no backend.

## 7. Out of scope

- Model changes: scores, limits, sectors.
- The catch log (phase 5) and rules (phase 6).
- New spots or species.
- A zoomable tile map.
