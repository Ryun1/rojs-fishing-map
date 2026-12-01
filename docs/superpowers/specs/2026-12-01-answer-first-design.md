# Pico Fishing Forecast: answer-first cleanup design

Date: 2026-12-01. Status: draft for the owner's approval; the owner chose approach B and the Unsafe rule in 5a. Builds on `2026-11-29-ui-rewrite-design.md` (implemented).

**(call)** marks a decision Claude made that the owner hasn't confirmed yet.

## 1. Why

The app answers one question: **which spot should I fish?** Usually the question is "today, in the next few hours". Sometimes it's "is there a better time this week?" The owner said the two come up about equally, with today first.

The engine already answers this well. The UI makes you work for the answer:

- Home stacks a full time bar (day strip, scrubber, Now/Dawn/Dusk, window popover) and a sticky compact time row above the map, and only then the verdict.
- The same "where and when" question can be answered on three screens: Home, Week, and each fish's 7-day list.
- The Spot screen leads with conditions tiles and a "why" card, and puts the answer to "is it safe, and when's best?" further down, in the "Through the day" timeline.

Fish are **useful context, not the deciding factor**: it's nice to know what's likely at each spot, but the owner picks the spot on conditions. When the owner opens a spot, they check **is it safe and fishable, and when's the best time**.

## 2. Goals, non-goals, anti-goals

**Goals**
- The first line on Home answers "go here, at this time" for today. A second line says when a better time exists later this week.
- The first thing on the Spot screen answers "is it safe and fishable, and when's best?"
- Fewer controls and fewer tabs. Nothing on screen asks for setup before you get an answer.

**Non-goals**
- No changes to the engine: ratings, scores, tide and the forecast stay exactly as they are (golden tests unchanged).
- No new data sources or features.
- No visual restyle beyond what the new layout needs. Theme tokens, fonts and components are reused.

**Anti-goals** (failure even if it technically works)
- The headline recommends a spot that is Unsafe, or hides an active sea or wind warning.
- Moving things behind menus makes it slower to check a specific spot or time than it is today.
- The headline and the ranked list disagree about which spot is best without saying why.

## 3. Approaches considered

- **A. Trim in place.** Keep the screens and remove controls and tabs. Low risk, but Home is still "controls, map, verdict, list", only lighter.
- **B. Answer first (chosen by the owner).** Rebuild the top of Home and Spot around the decision, and apply all of A's trims too. More work (Verdict, TimeBar and their tests change), but it actually focuses the app.
- Rejected: **Week as the home screen**. It fits "plan the week" but makes the common "today" case slower.

Ship B in three steps, each deployable on its own:
1. Remove and simplify (section 4).
2. The new Home top (section 5).
3. The new Spot top (section 6).

## 4. Step 1: remove and simplify

**Tabs.** The bottom bar goes from four tabs to two: **Forecast** and **Fish**. About moves behind a menu button in the top bar (TopBar). Its contents (what-if values, theme, sources) are unchanged and stay at `#/about`.

**Week.** The Week tab goes. The `#/week` screen stays, reached only from the "better this week" line on Home and from a "See the week" link next to it (the link always shows, even with typed values or no forecast, where Week explains itself) **(call: it's cheap to keep, and it shows every spot across every day, which the headline doesn't)**. Its back link returns to Home.

**Fish picker.** The "Any fish" choice leaves the window popover. Ranking always uses `fishId = ''` (today's default: fishability weighted by the mean of the three best fish). A saved `fish` preference in `pico-prefs-v1` is ignored on load and dropped on the next save. The key's name and shape are kept so older installs still load. Spot cards keep their likely-fish line.

**Time controls.** On Home and in the Spot time sheet, the controls become one row of presets: **Now · Dawn · Dusk · Tomorrow**.
- *Tomorrow* means tomorrow's dawn window.
- A fifth button, **Other time…**, opens the existing full TimeBar (day strip, scrubber, window length) in a sheet, the way the Spot pill does today. Nothing is lost, only hidden.
- The sticky compact TimeRow on Home goes. The preset row is short enough to sit at the top of the page **(call)**.
- The window length stays a preference (default 3 h), set only inside the sheet.

**Fish detail.** The "best time on each of the next 7 days" list (FishWeekList) goes. In its place is one line: **"Best spot at HH:MM: <spot> · <level>"** (as built), linking to that spot. It comes from `bestPerFish` for this fish at the chosen time. The season chart, caveat and source stay. The Fish list keeps its season and best-spot columns.

## 5. Step 2: Home, answer first

From top to bottom:

```
Now · Dawn · Dusk · Tomorrow · Other time…
┌───────────────────────────────────────────┐
│ GO TO                                     │
│ Lajes pier                         Fair   │
│ Best 06:00–09:00 · Top fish: Bream, Mackerel │
│ Better: Thu morning at Madalena (Good)  → │
└───────────────────────────────────────────┘
[ map with rated spots ]
Other spots
2. Madalena      Fair   Bream
3. Cais do Pico  Poor   swell
```

**Headline card** (replaces Verdict's "best" case):
- **Spot:** `app.ranked[0]`, the same spot as the top of the list, so the headline and list can't disagree.
- **Level:** that spot's level for the window.
- **Best time (call):** from that spot's `dayTimeline` and `stretches` for the chosen day. Only daylight cells count, from sunrise to sunset at the spot (`sunTimes`), and only cells from the start of the chosen window onward. Take the best level among those cells, then the longest stretch at that level, breaking ties by the earliest. Show it with its own level, e.g. "Good 15:00–17:00", because it can be better than the headline level, which is the worst half hour in the window. If the stretch covers all the remaining daylight, show "<Level> until sunset". If no daylight is left, look at tomorrow's daylight and say "Tomorrow".
- **Fish:** its top two likely fish at the start of the window.
- Tapping the card opens the spot.

**Better-this-week line:**
- Comes from `weekData`.
- **The rule (call):** compare week slots only with week slots, so both sides use the same rules (the worst hour, no tide). The baseline is the best level across all spots in the slot or slots the chosen window overlaps. It is capped at the chosen window's own best level, because a slot's level is its worst hour over 6 h and can be worse than the window's: a later slot at the window's level is not better. A slot is a candidate when it starts after the chosen window ends (later today counts) and some spot in it beats the baseline. Pick the earliest candidate, and the best spot within it. This works the same whether the chosen time is Now, Tomorrow or any other time.
- Text: "Better: <weekday> <part> at <spot>". Tapping it does what tapping a Week grid box does today (`pickSlot`: set the time and window, open that spot).
- When nothing later beats the chosen window, it reads "Nothing better later this week" **(call)** and links to `#/week`. The wording doesn't say "today", because the chosen time may be another day.
- Hidden with typed values, or with no live forecast.

**States the headline must cover** (each keeps today's Verdict wording where it exists):
- **Unsafe:** see section 5a for when it shows. It's a red card that says "Stay off the rocks", with the reason and the warning, and no "go to" line. It does show the better-this-week line. The UI writes this copy itself and doesn't use the engine's last sentence ("Look at the Week tab for a better day."), so `src/engine/text.ts` and the goldens stay unchanged **(call)**.
- **No forecast or loading:** today's 'none' wording and buttons (Retry, Use your own values).
- **Typed values in use:** the "Using your own conditions" banner above the card. No better-this-week line.
- **Warnings** stay app-wide, as they are today (Warnings in App).

### 5a. When the headline refuses to name a spot (owner's decision, 2026-12-01)

The red "Stay off the rocks" card shows whenever **even the top-ranked spot has an Unsafe half hour in the chosen window**, i.e. `app.ranked[0].level` is Unsafe. Because `compareRanked` only ranks such a spot first when every spot has one, this means every spot turns Unsafe at some point in the window. The headline never says "go to" next to an Unsafe rating.

The card still gives the short window when there is one: "<top spot> is fishable until HH:MM" (or "from HH:MM"), taken from that spot's `dayTimeline` stretches within the window. Below it comes the better-this-week line. When no live forecast is loaded, the 'none' state applies instead.

**Map and list:** the map moves below the headline, unchanged. The list is headed "Other spots" and starts at rank 2. Spot cards are unchanged. The desktop two-column layout keeps the headline and map on the left and the list on the right.

## 6. Step 3: Spot, answer first

From top to bottom:

```
‹ Best spots                     [Now · 3h ▾]
Lajes pier                              Good
Fishable · best 06:00–09:00
⚠ Yellow sea warning until 18:00   (if any)
[ Through the day: fishability, tide, sun ]
[ Conditions tiles ]
Likely fish: Bream · Mackerel · Wrasse   (rows, collapsed)
▸ Why this rating?   (WhyCard + note on how fish are scored)
▸ About this spot
▸ Limits used here
```

- **Answer line:** under the name, the level for the chosen window plus the best stretch, using the same rules as the Home headline. The name's badge switches from the level at the chosen moment to the window level, so it matches the Home card that opened it **(call)**. If the spot is Unsafe at the chosen time, it reads "Unsafe · fishable until/from HH:MM · <worst reason>", or "Unsafe for the rest of the day" (as built). A Poor window reads "Poor · …" rather than "Fishable".
- **Warnings** move up, right under the answer line.
- **"Through the day"** (DayTimeline) moves up to second. With no fish picker, it uses the spot's top fish (as it does today when nothing is picked).
- **Conditions tiles** stay, below the timeline.
- **Likely fish** rows stay collapsed by default, as today. Each row still opens its score breakdown.
- **WhyCard** moves into a collapsed "Why this rating?" section next to "About this spot" and "Limits used here".

## 7. Constraints

- Keep the hash routes working: `#/`, `#/spot/<id>`, `#/fish`, `#/fish/<id>`, `#/week`, `#/about`, and the legacy hashes. Old links still open the same screen.
- Keep the localStorage keys and their shapes (section 4 covers `fish`).
- Accessibility at today's level: headings, focus return to the card that opened a spot, 44 px targets, reduced motion.
- Keep both theme blocks in sync for any new tokens (CLAUDE.md).
- Tests: update the Vitest UI tests and the Playwright specs for Home, Spot, Week, Fish, the timebar and the shell. Add tests for the headline's best-stretch and better-this-week rules (pure functions in `src/ui/home.ts`). Engine golden tests must pass unchanged. The e2e check of the golden summary at 11:00 is rewritten against the new headline (same spot and level).

## 8. Left to the builder

- Component names and how Verdict, TimeBar and TimeRow get split or replaced.
- The exact copy, within the patterns above and the app's plain style.
- Where the menu button sits in TopBar and its icon.
- How the "Other time…" sheet opens on Home (inline below the presets or as an overlay), matching the Spot sheet.
- The order of commits within each step.
