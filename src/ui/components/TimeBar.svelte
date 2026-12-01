<!-- Any other time (opened by TimePresets' "Other time…"): the day strip, the scrubber over the chosen day and the window
     popover; on Home also the moon phase. On Home (no spotId) the strip follows the spot the verdict names (`follow`),
     else the best spot for the window, and the day bars the best spot per part of the day; with a spotId (the Spot
     screen) both are for that spot. -->
<script lang="ts">
  import { SPOTS } from '../../engine/data';
  import { dayTimeline } from '../../engine/forecast';
  import { tideAt } from '../../engine/tide';
  import { hm, whenLocal } from '../../engine/time';
  import { tick } from 'svelte';
  import { announce } from '../a11y';
  import { app, setWhen } from '../store.svelte';
  import { cellIndex, dayParts, HALF, monthShort, sameTimeOn, stripSpot, valueText, weekDates, weekday, type DayChip } from '../timebar';
  import { moonInfo, sunTimes } from '../../engine/sky';
  import DayStrip from './DayStrip.svelte';
  import Scrubber from './Scrubber.svelte';
  import WindowPopover from './WindowPopover.svelte';

  /* `follow` (Home): the spot the verdict names, so the strip under it never shows a different spot (the verdict rates
     right now, the ranking the whole window, so their first spots can differ). */
  let { spotId, follow }: { spotId?: string; follow?: number } = $props();

  const fixed = $derived(spotId ? SPOTS.findIndex(s => s.id === spotId) : -1);
  const chosen = $derived(Math.max(0, SPOTS.findIndex(s => s.id === app.spot)));
  /* The verdict's spot; else the best-ranked spot for the window, when any spot has a forecast for it; else the chosen spot. */
  const best = $derived(stripSpot(fixed, follow, app.ranked, chosen));
  const spot = $derived(SPOTS[best]);
  /* Home: say which spot the strip shows (or that nothing is rated). */
  const stripAt = $derived.by(() => {
    const top = app.ranked[0];
    return follow !== undefined || (top && top.level !== null) ? 'at ' + spot.name : 'no forecast';
  });

  /* The chosen day as primitives, so moving the time within a day doesn't redo the day's cells. */
  const y = $derived(app.at.y);
  const m = $derived(app.at.month);
  const d = $derived(app.at.d);
  const date = $derived(y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'));

  const cells = $derived(dayTimeline(spot, best, y, m, d, '', app.ctx, app.tideOverride));
  const tide = $derived.by(() => {
    const lag = spot.tideLag;
    if (!cells.length) return [];
    return [...cells.map(c => c.utc), cells[cells.length - 1].utc + HALF].map(u => tideAt(u, lag)?.level ?? null);
  });
  const sun = $derived.by(() => {
    const s = sunTimes(y, m, d, spot.lat, spot.lon);
    return { rise: whenLocal(date, hm(s.rise)).utc, set: whenLocal(date, hm(s.set)).utc };
  });

  const days: DayChip[] = $derived(weekDates(app.now).map((x, k) => ({
    date: x.date, name: k === 0 ? 'Today' : weekday(x.y, x.m, x.d), n: x.d, mon: monthShort(x.m),
    parts: dayParts(app.week, x.date, fixed >= 0 ? fixed : undefined),
  })));

  /* Home shows the moon phase for the chosen day under the strip (legacy #sunline; planning only, it rates nothing).
     The spot screen has it in its Light tile instead. */
  const moon = $derived(moonInfo(y, m, d));

  /* The slider's value in words, as its aria-valuetext reads it. */
  const spoken = $derived.by(() => {
    const k = cellIndex(cells, app.when);
    return valueText(app.when, k >= 0 ? cells[k].level : null, spot.name);
  });

  /* Day chips say where the time went; the slider's own keys and drags are read by its aria-valuetext. */
  async function said(): Promise<void> {
    await tick();
    announce(spoken);
  }

  function pickDay(iso: string): void {
    const [py, pm, pd] = iso.split('-').map(Number);
    setWhen(sameTimeOn(py, pm, pd, app.when));
    void said();
  }
</script>

<section class="timebar" aria-label="When">
  <DayStrip {days} selected={date} onpick={pickDay} />
  <div class="scrubwrap">
    {#if fixed < 0}
      <!-- Which spot the strip shows; the slider's own value text already says it, so this is for the eye only. -->
      <span class="strip-at" aria-hidden="true">{stripAt}</span>
    {/if}
    <Scrubber {cells} value={app.when} len={app.len} spotName={spot.name} {tide} {sun} nowMs={app.now} onchange={u => setWhen(u)} />
    <div class="axis" aria-hidden="true"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div>
  </div>
  <div class="row"><WindowPopover /></div>
  {#if fixed < 0}<p class="moon">{moon}</p>{/if}
</section>

<style>
  .timebar {
    position: relative; display: flex; flex-direction: column; gap: 10px; padding: 6px 16px 14px;
    background: var(--surface); border-bottom: 1px solid var(--line);
  }
  .scrubwrap { position: relative; }
  .strip-at {
    position: absolute; top: 3px; right: 4px; z-index: 1; padding: 0 5px; border-radius: 4px; pointer-events: none;
    background: color-mix(in srgb, var(--surface) 85%, transparent); color: var(--muted);
    font-size: 11px; font-weight: 600; line-height: 16px;
  }
  .axis {
    display: flex; justify-content: space-between; margin-top: 4px;
    font-family: var(--font-data); font-size: 11px; color: var(--muted);
  }
  .row { display: flex; justify-content: flex-end; }
  .moon {
    margin: -4px 0 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    font-size: 12px; color: var(--muted);
  }
</style>
