# Answer-first cleanup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Home and Spot lead with the answer ("go here, at this time"), and cut the controls and tabs that get in the way.

**Architecture:** The new rules (best time, better-this-week, the Unsafe headline, the spot answer line) are pure functions in `src/ui/home.ts` and `src/ui/spot.ts`. They are built on the existing engine (`dayTimeline`, `spotWindow`, `weekData`, `rankAt`), which this plan doesn't touch. Svelte components render the functions' results. The work ships in three steps (Tasks 1–4, 5–6, 7), and each step is deployable on its own.

**Tech Stack:** Vite 6, Svelte 5 (runes), TypeScript, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-01-answer-first-design.md` (read it first; section numbers below refer to it).

## Global Constraints

- Work on a branch `answer-first` off `main`. Never commit to `main`.
- Don't modify anything under `src/engine/`, `tests/golden/` or `tests/legacy/`. `npm test` engine tests must pass unchanged.
- Fishability levels are indices into `LEVELS` (`src/engine/conditions.ts`): 0 Good, 1 Fair, 2 Poor, 3 Unsafe. Lower is better.
- All times shown to the user are Azores local, formatted with `hmLocal` / `hm` from `src/engine/time.ts`.
- Keep the routes `#/`, `#/spot/<id>`, `#/fish`, `#/fish/<id>`, `#/week`, `#/about` and the legacy hashes working.
- Keep the localStorage keys `pico-live-v1`, `pico-warn-v1` and `pico-prefs-v1` and their shapes.
- Touch targets are at least 44 px. There's no horizontal scroll at 360 px. Any new colour token goes in both dark blocks of `theme.css`.
- Each task updates the README "Screens" section for whatever it changes.
- Before each commit: `npm test`, `npm run check`, and `npm run build && npm run e2e -- --workers=1` for the specs the task touched.

## Review Focus

1. **A forecast that ends mid-week:** `weekData` slots are `null`. `betterSlot` must skip null levels and never suggest a slot without a forecast. Test in Task 5.
2. **A window at night (e.g. 23:00)** overlaps no morning, afternoon or evening slot. `betterSlot` falls back to the headline level. With no fallback it returns null and must not throw. Test in Task 5.
3. **Chosen time after sunset:** `bestTime` finds no daylight cells, so the headline must show tomorrow's best time, labelled "Tomorrow". Test in Task 5 (`bestTimeFor`).
4. **Typed (manual) values:** the better-this-week line and the "See the week" link are hidden, and the headline still rates. Test in Task 6 e2e.
5. **An older install with a saved fish preference:** after the upgrade the ranking ignores it, and no "Any fish" text appears. Test in Task 1.

---

## Step 1: remove and simplify

### Task 1: Drop the fish picker

**Files:**
- Modify: `src/ui/store.svelte.ts` (`restore`, `setPrefs`)
- Modify: `src/ui/components/WindowPopover.svelte` (remove the fish radio group; button text is the window length only, e.g. "3 h")
- Modify: `src/ui/screens/Spot.svelte:120` (`fishId={fish[0]?.sp.id ?? ''} picked={false}`)
- Modify: `src/ui/screens/Home.svelte:17` (`fish: ''`)
- Test: `tests/ui/store.test.ts`, `tests/e2e/timebar.spec.ts`

**Interfaces:**
- Produces: `app.fish` is always `''`. The field stays, so the engine call sites keep their signatures.

- [ ] **Step 1: Write the failing test.** In `tests/ui/store.test.ts`, add `test('a saved fish preference is ignored on restore', …)`. Put `pico-prefs-v1 = {"fish":"sargo","len":4,"theme":"dark"}` in the test storage and call `restore()`. Then `expect(app.fish).toBe('')`, `expect(app.len).toBe(4)`, `expect(app.theme).toBe('dark')`. Call `setPrefs({ len: 2 })` and check that the saved JSON's `fish` is `''`.
- [ ] **Step 2: Run** `npx vitest run tests/ui/store.test.ts`. Expected: FAIL, because `app.fish` is `'sargo'`.
- [ ] **Step 3: Implement.** In `restore`, set `app.fish = ''` regardless of `p.fish`. In `setPrefs`, drop the `p.fish` branch and always save `fish: ''`. In WindowPopover, remove the fish fieldset and `fishName`, keeping the date input and the lengths.
- [ ] **Step 4: Update e2e.** In `tests/e2e/timebar.spec.ts`, rename the test "the window popover sets length and fish, closes on Escape, and the fish survives a reload" to "the window popover sets length, closes on Escape, and the length survives a reload". Remove the fish assertions. Add: `await expect(page.getByText('Any fish')).toHaveCount(0)`.
- [ ] **Step 5: Run** the unit tests, then `npm run build && npm run e2e -- --workers=1 tests/e2e/timebar.spec.ts tests/e2e/spot.spec.ts`. Expected: PASS.
- [ ] **Step 6: Commit** with the message `Drop the fish picker: spots are always ranked for any fish`.

### Task 2: Two tabs, About in the top bar, Week off the tab bar

**Files:**
- Modify: `src/ui/router.svelte.ts` (`TabId`, `tabOf`)
- Modify: `src/ui/components/TabBar.svelte` (two tabs)
- Modify: `src/ui/components/TopBar.svelte` (an About link)
- Modify: `src/ui/App.svelte` (panel labelling)
- Modify: `src/ui/screens/Week.svelte` (back link)
- Test: `tests/ui/router.test.ts`, `tests/e2e/shell.spec.ts`, `tests/e2e/week.spec.ts`, `tests/e2e/about.spec.ts`

**Interfaces:**
- Produces: `export type TabId = 'home' | 'fish'` and `export function tabOf(r: Route): TabId | null`. It returns `'home'` for home and spot, `'fish'` for fish, and `null` for week and about.

- [ ] **Step 1: Write the failing test.** In `tests/ui/router.test.ts`, check that `tabOf({ name: 'week' })` and `tabOf({ name: 'about' })` are `null`, `tabOf({ name: 'spot', id: 'x' })` is `'home'`, and `tabOf({ name: 'fish', id: 'sargo' })` is `'fish'`.
- [ ] **Step 2: Run** `npx vitest run tests/ui/router.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `TabBar` lists Forecast and Fish only, in a 2-column grid. When `tabOf` is null, no tab is selected and the first tab is the tab stop.
  - `App`'s `#panel` gets `aria-labelledby="tab-…"` only when `tabOf(route)` is non-null. Otherwise it gets `aria-label` "About" or "This week".
  - `TopBar` gets an icon link to `#/about` (aria-label "About and settings", at least 44×44, using the old About tab's circle-i icon), between the title and the StatusPill.
  - `Week` gets a back link "‹ Forecast" to `#/`, styled like FishDetail's `.back`. It steps back in history when `cameFrom() === 'home'`.
- [ ] **Step 4: Update e2e.**
  - `shell.spec.ts`: the tab tests use two tabs. Add `test('About opens from the top bar link and Week has no tab', …)`, which asserts `getByRole('tab')` has count 2 and that clicking the About link shows `#/about`.
  - `week.spec.ts`: open the screen by `page.goto('#/week')`, not by the tab.
  - `about.spec.ts`: open via the top-bar link.
  - Legacy hashes `#about` and `#seasons` still route.
- [ ] **Step 5: Run** the unit tests, then e2e for shell, week, about and smoke. Expected: PASS.
- [ ] **Step 6: Commit** with the message `Two tabs: About moves to the top bar, Week leaves the tab bar`.

### Task 3: Time presets on Home and in the Spot sheet

**Files:**
- Create: `src/ui/components/TimePresets.svelte`
- Modify: `src/ui/timebar.ts` (add `tomorrowDawn`)
- Modify: `src/ui/screens/Home.svelte` (replace `TimeBar split` + `TimeRow` with `TimePresets`)
- Modify: `src/ui/screens/Spot.svelte` (the time pill's sheet shows `TimePresets spotId={spot.id}`)
- Delete: `src/ui/components/TimeRow.svelte`
- Test: `tests/ui/timebar.test.ts`, `tests/e2e/timebar.spec.ts`, `tests/e2e/home.spec.ts`

**Interfaces:**
- Consumes: `sunStart(y, m, d, at, 'dawn')` and `weekDates(nowMs)` from `src/ui/timebar.ts`, and `setWhen`, `setNow` and `setPrefs` from the store.
- Produces:
  - `export function tomorrowDawn(nowMs: number, at: LatLon): number` returns the UTC ms of the Dawn preset's start on the local day after `nowMs`.
  - `TimePresets.svelte` props: `{ spotId?: string }`.

- [ ] **Step 1: Write the failing test.** In `tests/ui/timebar.test.ts`, `tomorrowDawn(Date.UTC(2026, 10, 24, 14), SPOTS[0])` should equal `whenLocal('2026-11-25', hm(sunStart(2026, 11, 25, SPOTS[0], 'dawn'))).utc`. Also check that a `nowMs` of 23:30 local on 24 Nov (`Date.UTC(2026, 10, 25, 0, 30)`) still gives 25 Nov.
- [ ] **Step 2: Run** `npx vitest run tests/ui/timebar.test.ts`. Expected: FAIL (not exported).
- [ ] **Step 3: Implement `tomorrowDawn`** with `weekDates(nowMs)[1]`.
- [ ] **Step 4: Implement `TimePresets.svelte`.**
  - One wrapping row of pill buttons: **Now · Dawn · Dusk · Tomorrow · Other time…**, then the readout `windowText(app.when, app.len)`.
  - Now is always shown, with `aria-pressed={app.followNow}`.
  - Dawn and Dusk keep TimeBar's `sunAt` behaviour.
  - Tomorrow calls `setPrefs({ len: 3 })` and then `setWhen(tomorrowDawn(app.now, SPOTS[chosen]))`.
  - Other time… toggles (`aria-expanded`) an inline region below the row that holds `<TimeBar spotId={spotId} />` (full mode, so it includes the window popover). Escape closes it and returns focus to the button.
  - Move TimeBar's `said()` announce into a shared helper, or repeat it, so the presets announce where the time went.
- [ ] **Step 5: Wire it in.**
  - Home: `<TimePresets />` at the top in a sticky wrapper (`position: sticky; top: 0; z-index: 10`). Keep the `scrollPaddingTop` effect bound to its height. Delete `toBar` and the TimeRow import.
  - Spot: the pill's sheet renders `<TimePresets spotId={spot.id} />`.
- [ ] **Step 6: Update e2e.**
  - In `timebar.spec.ts`, every test that used the always-visible day strip or scrubber on Home first clicks `getByRole('button', { name: 'Other time…' })`.
  - Add `test('Tomorrow sets a 3 h window from tomorrow's dawn', …)`. Freeze at `2026-11-24T14:00:00Z`, click Tomorrow, and expect the readout to start with `Wed 25 Nov` and to show the sunStart dawn time for the chosen spot.
  - Add `test('the presets row has no horizontal scroll at 360 px', …)`.
- [ ] **Step 7: Run** the unit tests, then e2e for timebar, home and spot. Expected: PASS.
- [ ] **Step 8: Commit** with the message `Time presets (Now, Dawn, Dusk, Tomorrow, Other time) replace the always-open time bar`.

### Task 4: Fish page: best spot now instead of the 7-day list

**Files:**
- Modify: `src/ui/screens/FishDetail.svelte`
- Modify: `src/ui/fishview.ts` (remove `weekKey`, `cachedWeek`, `bestWeek` and their memo, which nothing else uses)
- Delete: `src/ui/components/FishWeekList.svelte`
- Test: `tests/ui/fishview.test.ts` (drop the tests for the removed functions), `tests/e2e/fish.spec.ts`

**Interfaces:**
- Consumes: `bestPerFish(conds, when, tideOverride)` from `src/engine/forecast.ts`, and `NO_SPOT` and `NEEDS_FORECAST` from `src/ui/fishview.ts`.

- [ ] **Step 1: Write the failing e2e test.** In `tests/e2e/fish.spec.ts`, add `test('a fish page shows its best spot now and links to it', …)`.
  - Use the mid forecast, frozen at `2026-11-24T12:00:00Z`, and open `#/fish/sargo`.
  - Expect the text `Best spot now:`, followed by a link whose name is the spot that `bestPerFish` gives for sargo (compute it in the test from the engine with `fixtureFor('mid')`, as `home.spec.ts` does with goldens).
  - Clicking the link shows `#/spot/<id>`.
  - Also expect `getByText('Best time this week')` (FishWeekList's heading) to have count 0.
  - With `offline` and nothing saved, the line reads `NEEDS_FORECAST`.
- [ ] **Step 2: Run** `npm run build && npm run e2e -- --workers=1 tests/e2e/fish.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Replace the FishWeekList card with one line in the header card:
  - `Best spot now: <a href="#/spot/{id}">{name}</a> · {LEVELS[level]}`.
  - Use `NO_SPOT` when no spot is Good or Fair, and `NEEDS_FORECAST` when nothing is rated.
  - Delete FishWeekList and the unused fishview helpers. Remove any e2e tests that covered the 7-day list.
- [ ] **Step 4: Run** the unit tests, `npm run check`, and e2e for fish. Expected: PASS.
- [ ] **Step 5: Commit** with the message `Fish page: best spot now replaces the 7-day list`.

## Step 2: Home, answer first

### Task 5: The headline rules as pure functions

**Files:**
- Modify: `src/ui/home.ts`
- Test: `tests/ui/home.test.ts`

**Interfaces:**
- Consumes: `Cell`, `RankedSpot`, `WeekDay`, `SLOTS`, `dayTimeline` and `spotWindow` from `src/engine/forecast.ts`, `rankAt` from `src/engine/species.ts`, `spotCond` from `src/engine/conditions.ts`, `sunTimes` from `src/engine/sky.ts`, and `localMidnight`, `hmLocal` and `whenAt` from `src/engine/time.ts`.
- Produces (all exported from `src/ui/home.ts`):
  ```ts
  export type BestTime = { level: number; from: number; to: number; label: string; tomorrow: boolean };
  /** label: "HH:MM–HH:MM" (local, end exclusive) or "until sunset". */
  export function bestTime(cells: readonly Cell[], fromUtc: number, sun: { rise: number; set: number }): BestTime | null;
  /** Today's bestTime at the spot, else tomorrow's daylight from sunrise (tomorrow: true); null when neither has a rated non-Unsafe cell. */
  export function bestTimeFor(spot: Spot, i: number, when: When, ctx: CondCtx, tideOverride: TideState | null): BestTime | null;
  /** "best 06:00–09:00" when best.level === level, else "Good 15:00–17:00"; "Tomorrow " prefixed when best.tomorrow. */
  export function bestText(level: number, best: BestTime): string;
  /** "fishable until HH:MM" when the first cell in [fromUtc, toUtc) is Good or Fair (until the end of that run), else
      "fishable from HH:MM" at the first Good or Fair cell in the range, else null. */
  export function fishableIn(cells: readonly Cell[], fromUtc: number, toUtc: number): string | null;
  export type Better = { kind: 'better'; day: WeekDay; slot: number; si: number; level: number; label: string } | { kind: 'best' };
  export function betterSlot(week: readonly WeekDay[] | null, fromUtc: number, len: number, fallback: number | null): Better | null;
  export type Headline =
    | { kind: 'go'; r: RankedSpot; best: BestTime | null; fish: string[] }
    | { kind: 'unsafe'; r: RankedSpot; fishable: string | null }
    | { kind: 'none' };
  export function headline(ranked: readonly RankedSpot[], when: When, len: number, ctx: CondCtx, tideOverride: TideState | null): Headline;
  ```

**Rules the tests pin** (spec sections 5 and 5a):
- `bestTime` only counts cells with `rise <= c.utc < set`, `c.utc + HALF > fromUtc` (the cell in progress counts), and a non-null level other than 3. It takes the lowest level among them, then the longest run of consecutive cells at that level, breaking ties by the earliest. If that run ends at the last counted cell and starts at the first, the label is `"until sunset"`. With no counted cell, it returns null.
- `betterSlot`:
  - A slot's interval is `localMidnight(day) + [SLOTS[s][0], SLOTS[s][1]) h`.
  - The baseline is the lowest non-null level over all spots in the slots that overlap `[fromUtc, fromUtc + len h)`. If no slot overlaps, the baseline is `fallback`. If that's also null, it returns null.
  - A candidate is a slot that starts at or after the window end and has some spot with a non-null level below the baseline. Take the earliest candidate, and within it the lowest level, with the lowest spot index on a tie.
  - The label is `"Better: " + when + " " + slotName + " at " + spot.name`. `when` is `"This"` on the window's local date, `"Tomorrow"` on the next, and otherwise the weekday (`DAYS`). With `"This"`, it reads e.g. "Better: This evening at Madalena".
  - With no candidate it returns `{ kind: 'best' }`. With a null or empty week, it returns null.
- `headline`: `ranked[0].level === null` gives `none`, `3` gives `unsafe` (`fishable` from `fishableIn` over the spot's `dayTimeline` within the window), and otherwise `go`. For `go`, `fish` is the names of the top two from `rankAt(spot, spotCond(spot, i, when, ctx), when, tideOverride)`.

- [ ] **Step 1: Write the failing tests** in `tests/ui/home.test.ts`. Synthetic cells for local Tue 24 Nov 2026: `M = Date.UTC(2026, 10, 24, 1)` (local midnight, UTC-1), cell k has `utc = M + k * 1800000`, `sun = { rise: M + 15 * HALF, set: M + 35 * HALF }` (07:30 to 17:30).
  - `bestTime: the longest run at the best level`. Levels are all 1, with k 30–33 at 0, and `from = M + 20 * HALF`. Expect `{ level: 0, label: '15:00–17:00', tomorrow: false }` (use `toMatchObject`).
  - `bestTime: earliest on a tie`. Good at k 16–17 and k 30–31. Expect `label '08:00–09:00'`.
  - `bestTime: longer beats earlier`. Good at k 16–17 and k 24–27. Expect `'12:00–14:00'`.
  - `bestTime: covers the rest of daylight`. All levels 1 and `from = M + 34 * HALF`. Expect `{ level: 1, label: 'until sunset' }`.
  - `bestTime: the cell in progress counts`. Good only at k 20 and `from = M + 20 * HALF + 600000`. Expect `'10:00–10:30'`.
  - `bestTime: null after sunset, or when all is Unsafe or unrated`. Use `from = M + 36 * HALF`, all levels 3, and all levels null.
  - `bestText`. `bestText(1, { level: 1, label: '06:00–09:00', tomorrow: false, … })` is `'best 06:00–09:00'`. Level 0 with level 1 gives `'Good 15:00–17:00'`. With `tomorrow: true` it gives `'Tomorrow Good 07:00–10:00'`.
  - `fishableIn`. Levels 1 at k 20–21, then 3. `fishableIn(cells, M + 20 * HALF, M + 26 * HALF)` is `'fishable until 11:00'`. Levels 3 at k 20–24, then 1 at k 25. Expect `'fishable from 12:30'`. All 3 gives `null`.
  - `betterSlot`. Synthetic week: 7 `WeekDay`s from Tue 24 Nov 2026, with `row = SPOTS.map(() => [1, 1, 1])`, window `from = whenLocal('2026-11-24', '10:00').utc`, `len = 3`.
    - Set `days[2].row[2][0] = 0` → `{ kind: 'better', label: 'Better: Thu morning at ' + SPOTS[2].name }`.
    - Set `days[0].row[1][2] = 0` (Tue evening) → `'Better: This evening at ' + SPOTS[1].name`.
    - Set `days[1].row[0][0] = 0` → `'Better: Tomorrow morning at ' + SPOTS[0].name`.
    - Every level 0 → `{ kind: 'best' }`.
    - `days[0].row[0][1] = 0` (Tue afternoon overlaps the 10:00–13:00 window, so it's baseline, not a candidate) → `{ kind: 'best' }`.
    - Null levels: `days[3]` all null, plus `days[4].row[0][0] = 0` → points to Sat morning, never `days[3]`.
    - Night window at `whenLocal('2026-11-24', '23:00')` with `fallback 1` and `days[1].row[0][1] = 0` → `'Better: Tomorrow afternoon at ' + SPOTS[0].name`. The same with `fallback null` → `null`.
    - `betterSlot(null, …)` and `betterSlot([], …)` → `null`.
  - `bestTimeFor after sunset looks at tomorrow`. Use the existing `ctx` (mid fixture, 48 h from 24 Nov 00:00 UTC) at `whenAt(Date.UTC(2026, 10, 24, 20))` (19:00 local) for `SPOTS[0]`. Expect `tomorrow: true` and a non-null `label`.
  - `headline follows ranked[0]`. With `ranked = rankSpots(Date.UTC(2026, 10, 24, 12), 3, '', ctx)`, expect `headline(...)` to have `kind: 'go'`, `r: ranked[0]` and `fish.length === 2`. With the rough fixture, expect `kind: 'unsafe'`. With `live: null`, expect `kind: 'none'`.
- [ ] **Step 2: Run** `npx vitest run tests/ui/home.test.ts`. Expected: FAIL (not exported).
- [ ] **Step 3: Implement** the functions in `src/ui/home.ts` to those signatures and rules.
- [ ] **Step 4: Run** `npx vitest run tests/ui/home.test.ts`, then `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** with the message `Headline rules: best time, better this week, fishable window`.

### Task 6: The new Home

**Files:**
- Create: `src/ui/components/Headline.svelte`
- Modify: `src/ui/screens/Home.svelte`
- Modify: `src/ui/home.ts` (remove `rankedHeading` and its test; the list heading becomes the constant "Other spots")
- Test: `tests/e2e/home.spec.ts`

**Interfaces:**
- Consumes: `headline`, `bestText` and `betterSlot` (Task 5), `pickSlot` from `src/ui/week.ts`, and the existing `Verdict` (only for the `none` state and the manual banner).
- Produces: `Headline.svelte` props `{ h: Headline; better: Better | null; onopen: (id: string) => void; onbetter: (b: Extract<Better, { kind: 'better' }>) => void }`.

- [ ] **Step 1: Write the failing e2e tests** in `tests/e2e/home.spec.ts`.
  - Rewrite `'verdict and cards follow the engine, and match the golden case at 11:00'` as `'the headline names the top-ranked spot with its level and best time'`. At the golden case's time, the heading in the headline card (`getByRole('heading', { level: 3 })` inside `.headline`) holds the golden ranking's first spot name and level badge. The card contains `best ` or a level name followed by a time range, and `likely`. The list under `getByRole('heading', { name: 'Other spots' })` starts with the golden ranking's second spot.
  - Add `'the better line opens that spot at that day and part'`. Click the "Better:" link and expect `#/spot/<id>` and the pill readout for that day and part, as `week.spec.ts` checks for a grid tap.
  - Add `'all spots unsafe: stay off the rocks, no go-to line'`. With the rough fixture, expect `Stay off the rocks` and `getByText('Go to')` count 0.
  - Add `'typed values hide the better line and See the week'`.
  - Add `'no forecast keeps the old none wording and buttons'` (reuse the existing assertions for that state).
- [ ] **Step 2: Run** `npm run build && npm run e2e -- --workers=1 tests/e2e/home.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `Headline.svelte`.**
  - **go:** a card (`class="headline"`, the same surface, border and accent inset as `.verdict`) with an eyebrow `Go to`. The h3 is the spot name plus `<Badge level={r.level} />`. Then the line `bestText(r.level, best) + ' · ' + fish.join(', ') + ' likely'`, which leaves out the best part when `best` is null. The whole card is a button that calls `onopen`.
  - **unsafe:** a red card (`.bad` styling). Eyebrow `Every spot turns Unsafe in this window`, h3 `Stay off the rocks`, then `r.worstWhy`, then `r.spot.name + ' is ' + fishable` when `fishable` is set.
  - **Better line,** under either card: a link-styled button with `better.label` for `kind: 'better'`, or the text `Nothing better later this week` for `kind: 'best'`. Next to it is a `See the week` link to `#/week`. Hidden when `better` is null.
- [ ] **Step 4: Rework `Home.svelte`.** In order:
  1. TimePresets (sticky)
  2. the manual banner (from Verdict)
  3. Headline, or Verdict when `h.kind === 'none'`
  4. MapView
  5. "Other spots": `app.ranked.slice(1)`, with each card's `rank={k + 2}`.

  `better = app.source === 'manual' || !app.live ? null : betterSlot(app.week, app.when, app.len, app.ranked[0]?.level ?? null)`.

  `onbetter` copies `Week.svelte`'s `pick`: it uses `pickSlot(b.day, b.si)`, sets `app.len`, `app.spot` and `setWhen`, then calls `go('/spot/' + id)`.

  At ≥900 px, keep the two columns: headline and map on the left, list on the right.
- [ ] **Step 5: Run** the unit tests, `npm run check`, and the full `npm run e2e -- --workers=1`. Expected: PASS.
- [ ] **Step 6: Commit** with the message `Home leads with the answer: go here, best time, better this week`.

## Step 3: Spot, answer first

### Task 7: The Spot answer line and new order

**Files:**
- Modify: `src/ui/spot.ts` (add `spotAnswer`)
- Modify: `src/ui/screens/Spot.svelte`
- Test: `tests/ui/spot.test.ts`, `tests/e2e/spot.spec.ts`

**Interfaces:**
- Consumes: `spotWindow` and `dayTimeline` from the engine, and `bestTimeFor`, `bestText` and `fishableIn` from Task 5.
- Produces: `export function spotAnswer(spot: Spot, i: number, when: When, len: number, ctx: CondCtx, tideOverride: TideState | null): { level: number | null; line: string }`.
  - `level` is `spotWindow(spot, i, when.utc, len, '', ctx, tideOverride).level`.
  - `line` is `'No forecast for this time'` when `level === null`.
  - When `level === 3`: `'Unsafe · ' + fishableIn(today's cells, when.utc, end of day)`, or `'Unsafe all day'` when that is null.
  - Otherwise: `'Fishable · ' + bestText(level, best)`, or plain `'Fishable'` when `bestTimeFor` is null.

- [ ] **Step 1: Write the failing tests** in `tests/ui/spot.test.ts` with the mid, rough and null contexts used by `home.test.ts`.
  - `spotAnswer` at Madalena, `whenAt(Date.UTC(2026, 10, 24, 12))`, len 3: `level` equals `rankSpots(...)` Madalena's level, and `line` starts with `'Fishable · '`.
  - Rough: `line` matches `/^Unsafe( all day| · fishable from \d\d:\d\d)$/`.
  - No live: `{ level: null, line: 'No forecast for this time' }`.
- [ ] **Step 2: Run** `npx vitest run tests/ui/spot.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `spotAnswer`.**
- [ ] **Step 4: Reorder `Spot.svelte`** (spec section 6).
  - The header's `<Badge>` uses `answer.level` (the window level). Under `.place` goes `<p class="answer">{answer.line}</p>`.
  - Body order:
    1. `<Warnings inline />`
    2. `DayTimeline`
    3. Conditions
    4. Likely fish (the rows stay collapsed)
    5. the `.more` section
  - In `.more`, a new first toggle, "Why this rating?", holds `WhyCard`. It's collapsed by default, with `aria-expanded` and `aria-controls="spot-why"`, matching the existing two toggles.
- [ ] **Step 5: Update e2e** in `tests/e2e/spot.spec.ts`.
  - Tests that read WhyCard text first click `Why this rating?`.
  - Add `test('the answer line and badge match the Home card that opened the spot', …)`. Click the headline card on Home and expect the spot badge text to equal the Home badge text, and `.answer` to start with `Fishable · `.
  - Add `test('Why this rating? is collapsed by default', …)`.
  - Any test that asserts "Look at the Week tab" in the Unsafe text: remove that assertion from the Spot screen (the engine string is untouched; the Spot screen doesn't render the summary).
- [ ] **Step 6: Update the README** "Screens" section to describe the final Home, Spot, Week (no tab), Fish and About (top-bar link).
- [ ] **Step 7: Full verification.** Run `npm test`, `npm run check`, `npm run build`, then `npm run e2e -- --workers=1`. Expected: all pass, and the engine golden tests are unchanged (`git diff main -- src/engine tests/golden tests/legacy` is empty).
- [ ] **Step 8: Commit** with the message `Spot leads with fishable and the best time; why folds away`.
