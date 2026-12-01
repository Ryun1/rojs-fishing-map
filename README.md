# Pico Fishing Forecast

An installable PWA giving a fishing forecast for Pico, Azores: which spot to fish and when, with the conditions, tides and the fish most likely at each spot. Built with Vite, Svelte 5 and TypeScript; it works offline once loaded.

## Files

| File | Purpose |
|---|---|
| `index.html` | The entry page |
| `src/engine/` | The forecast engine, pure TypeScript with no DOM: conditions, ratings, species scores, sun and moon, and the tide calculation for Horta (`tide.ts`) |
| `src/ui/` | The Svelte app: store, hash routes (`#/`, `#/spot/<id>`, `#/fish`, `#/week`, `#/about`), screens, components and the theme (`theme.css`) |
| `data/` | Spots, species and the sea temperature normal (see `CLAUDE.md` for which tools generate what) |
| `img/` | Species photos (crops of own catch photos, location/date metadata removed). Six fish have a photo; the others are drawings in the app (`src/ui/fish-drawings.ts`, from the legacy app) |
| `public/` | Copied into the build as is: the app icons `icon-192.png` and `icon-512.png` |
| `vite.config.ts` | Build config, including the generated service worker and web manifest (`vite-plugin-pwa`) |
| `tests/` | Vitest unit tests (`engine/`, `ui/`), Playwright screen tests (`e2e/`), golden outputs from the legacy app (`golden/`) and the legacy app itself (`legacy/index.html`, not shipped) |
| `.github/workflows/deploy.yml` | Builds and publishes to GitHub Pages |

## Screens

- **Home** (`#/`): a row of time presets stays at the top: Now, Dawn, Dusk (3 h windows from an hour before sunrise or two before sunset on the chosen day), Tomorrow (tomorrow's dawn window) and Other time…, then the chosen window. Other time… opens the full time bar under the row: the seven-day strip, a slider through the day, the moon phase, and the "3 h" button that sets any date and the window length (1 to 6 hours). Spots are always ranked for any fish. The map marks each spot's rating for that window, with the wind and sea arrows; **Use my location** under the map draws your position, picks the nearest spot when you are within 30 km, and makes sun times use your position. Above the map, the headline answers first: "Go to" the top-ranked spot with its rating, its best stretch of daylight (e.g. "Good 15:00–17:00", or "Fair until sunset") and its top two fish ("Top fish: …"); tap it to open the spot. When even the top spot turns Unsafe in the window it says "Stay off the rocks" instead, with the reason and any short fishable stretch. Under it, "Better: Thu morning at São Roque" opens the first later part of the week where some spot beats the chosen window (or it says "Nothing better later this week"), next to a **See the week** link; both are hidden with typed values or no forecast. With no forecast the old verdict shows, with **Try the forecast again** and **Enter conditions by hand**. Below the map, **Other spots** lists the rest from 2 down (or **Spots**, every spot from 1, when there is no forecast or every spot turns Unsafe), each card with its rating, the best fish and its worst moment.
- **Spot** (`#/spot/<id>`): answers first. Under the name, the badge is the spot's rating for the chosen window (the same as on the Home card that opened it), and a line says "Fishable · best 06:00–09:00" by the headline's rules ("Poor · …" when the window is Poor), or when Unsafe "Unsafe · fishable from 15:00" or "Unsafe for the rest of the day", with the worst reason. Then any warnings, the spot's hazard note, "Through the day" (fishability, the top fish's best windows, the tide curve, sunrise and sunset, with a slider that moves the shared time), the conditions, and the likely fish with each score broken down (rows collapsed). Folded away at the bottom: **Why this rating?** (the reasons for the rating at the chosen time), **About this spot** and **Limits used here**. The time pill at the top opens the same presets for this spot, and the "‹ Forecast" link goes back to Home (or "‹ Back" to the week or fish page that opened it).
- **Week** (`#/week`): one row per spot and one column for each of the next 7 days, each box split into morning, afternoon and evening. Tap a box to open that day, spot and time. It has no tab: open it from Home's better line or See the week link, or by its address, with a "‹ Forecast" link back.
- **Fish** (`#/fish`, `#/fish/<id>`): every fish with how much it is in season this month and its best spot at the chosen time; one fish shows its season by month and its best spot at the chosen time. The lizardfish has no landings curve, so its season is a flat guess: it says "No season data" and comes last when fish are ranked by season.
- **About** (`#/about`, the "i" icon in the top bar): typed what-if values instead of the forecast, the theme, and the sources.

A spot is rated by its worst half hour in the window. An orange or red sea warning makes every spot Unsafe; a yellow sea warning makes spots open to the swell Unsafe and the rest no better than Poor; any wind warning makes every spot no better than Poor. The forecast is saved on the phone, so the app still works offline and shows how old the forecast is.

## Species scores

Each fish's score (0 to 100) is how often it is caught from the shore × how much it is in season × how active it is at that time of day × how well the spot suits it × a small conditions adjustment. Season curves come from the SREA Pico landings (`tools/season.py`); the other numbers are in `data/species.json` (`base`, `time`, `deep`, `kind`, `warm`, `wave`, `tide`) and the spot depths in `data/spots.json` (`d`). Sea temperature only counts when it is at least 1 °C off its 1991 to 2020 normal for the date, from `data/sst-normal.json`, which `python3 -I tools/sst_normal.py` rebuilds from the research climatology. Tapping a fish shows each part and whether it is measured, estimated or angler lore.

## Run locally

```sh
npm install
npm run dev
```

Open the address Vite prints. To try the built app, including the service worker and offline use: `npm run build && npm run preview`, then open http://localhost:4173. `localhost` counts as a secure context, so the service worker and geolocation work there.

## Tests

```sh
npm test                      # engine and UI unit tests (Vitest)
npm run e2e -- --workers=1    # screen tests in Chromium (Playwright), against a fresh build
npm run check                 # type and Svelte checks
```

See `tests/README.md`.

## Deploy

The site is GitHub Pages at https://ryun1.github.io/rojs-fishing-map/. On every push to `main`, `.github/workflows/deploy.yml` runs `npm ci`, `npm test` and `npm run build`, and publishes `dist/`. In the repo's Settings > Pages, set the source to **GitHub Actions** (once). The app is served from the `/rojs-fishing-map/` subpath, so asset URLs stay relative and routes stay hash-based.

Install on Android: open the page in Chrome → menu → **Add to Home screen** / **Install app**. Open from the home screen; on Home, tap **Use my location** under the map and allow location.

For a real APK (Play Store or sideloading): give the hosted URL to pwabuilder.com, or wrap the build with Capacitor.

## Updating

The service worker is generated at build time with a precache of every built file, so there is no cache version to bump: deploy and installed copies update themselves on their next visit.

## Data sources

- **Weather / marine:** Open-Meteo (`api.open-meteo.com`, `marine-api.open-meteo.com`), fetched live.
- **Tides:** computed in the app for any date from the TICON-4 tidal constants for Horta (Hart-Davis, Dettmering and Seitz 2025, doi 10.17882/109129, CC BY 4.0), with the seasonal SA/SSA terms left out and a mean level of 0.96 m above chart datum. Checked against the Instituto Hidrográfico 2026 table: all 1,411 high and low waters matched, median 2 minutes and 3 cm out, worst 16 minutes and 8 cm. No yearly update needed.
