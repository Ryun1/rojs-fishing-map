<!-- "Through the day" at one spot (legacy renderBest): the stretches of each fishability level (headed "Fishability"),
     the top fish's best windows (headed "Best for <fish>", each with its peak score and the worst fishability in it), then the day as a slider (the fish's score bars over the fishability strip, the tide curve, dark hours and
     the Now line), the chosen half hour in words, a legend and the day's tides, sunrise and sunset. Moving the slider
     changes the shared time. -->
<script lang="ts">
  import { LEVELS } from '../../engine/rating';
  import type { Spot } from '../../engine/types';
  import { bestTimes, bestTimesParts } from '../../engine/text';
  import { tideAt } from '../../engine/tide';
  import { hm, whenLocal } from '../../engine/time';
  import { app, setWhen } from '../store.svelte';
  import { HALF } from '../timebar';
  import Scrubber from './Scrubber.svelte';

  /* `fishId`: the fish whose score the bars show (the top fish here at the chosen time), on the shared score. */
  let { spot, i, fishId }: { spot: Spot; i: number; fishId: string } = $props();

  const bt = $derived(bestTimes(app.at, spot, i, fishId, app.ctx, app.len, app.now, app.tideOverride, false));
  const f = $derived(bt.fish);
  const note = $derived.by(() => { const p = bestTimesParts(bt); return p[p.length - 1]; });
  const bars = $derived(f ? bt.tl.map((c, n) => (c.level === null ? null : f.sc[n])) : null);
  const tide = $derived(bt.tl.length ? [...bt.tl.map(c => c.utc), bt.tl[bt.tl.length - 1].utc + HALF].map(u => tideAt(u, spot.tideLag)?.level ?? null) : []);
  const date = $derived(app.at.y + '-' + String(app.at.month).padStart(2, '0') + '-' + String(app.at.d).padStart(2, '0'));
  const sun = $derived({ rise: whenLocal(date, hm(bt.sun.rise)).utc, set: whenLocal(date, hm(bt.sun.set)).utc });
  /* Legacy readTxt: "10:00–10:30: Fair, White seabream 85". */
  const spoken = $derived(bt.readout ? bt.readout.time + ': ' + bt.readout.text : '');
  /* Read down the first column, then the second, in time order. */
  const rows = $derived(Math.ceil(bt.keys.length / 2));
</script>

<section class="day" aria-labelledby="h-day">
  <h2 id="h-day">Through the day</h2>
  <h3 id="h-fishability">Fishability</h3>
  {#if bt.stretches.length}
    <ol class="windows" aria-labelledby="h-fishability">
      {#each bt.stretches as r (r.from)}<li><span class="t">{r.label}</span> <span class="r l{r.level}">{LEVELS[r.level]}</span></li>{/each}
    </ol>
  {:else}
    <p class="msg">No forecast for this date.</p>
  {/if}
  {#if f}
    <h3 id="h-fishwin">Best for {f.sp.name}</h3>
    {#if f.flat}
      <p class="msg">{f.sp.name} scores about the same all day ({Math.round(f.flat.lo)}–{Math.round(f.flat.hi)}), so no time stands out.</p>
    {:else if f.top.length}
      <ol class="windows fishwin" aria-labelledby="h-fishwin">
        {#each f.top as r (r.from)}<li><span class="t">{r.label}</span> <span class="sc">score {Math.round(r.peak)}</span> <span class="r l{r.level}">{LEVELS[r.level]} at worst</span></li>{/each}
      </ol>
    {:else}
      <p class="msg">No standout window for {f.sp.name} on this date.</p>
    {/if}
  {/if}
  <div>
    <Scrubber cells={bt.tl} value={app.when} len={app.len} spotName={spot.name} {tide} {sun} nowMs={app.now} {bars}
      label={'Time of day at ' + spot.name} valuetext={spoken || undefined} stripLabel={bt.stripLabel} barsLabel={bt.barsLabel || undefined} onchange={u => setWhen(u)} />
    <div class="axis" aria-hidden="true"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div>
  </div>
  {#if bt.readout}<p class="readout"><b>{bt.readout.time}</b> {bt.readout.text}</p>{/if}
  <div class="legend">
    <span><i class="sw-dark"></i>Dark</span>
    <span><i class="sw-tide"></i>Tide height</span>
    {#if bt.today}<span><i class="sw-now"></i>Now</span>{/if}
    {#if f}<span><i class="sw-fish"></i>{f.sp.name} score</span>{/if}
  </div>
  <ul class="keys" style:grid-template-rows={'repeat(' + rows + ', auto)'}>
    {#each bt.keys as k (k.name + k.m)}<li><b>{hm(k.m)}</b> {k.name}</li>{/each}
  </ul>
  <p class="msg note">{note}</p>
</section>

<style>
  .day {
    display: flex; flex-direction: column; gap: 10px; padding: 14px; min-width: 0;
    border-radius: 10px; border: 1px solid var(--line); background: var(--surface);
  }
  h2 { font-size: 22px; line-height: 1; }
  /* The two lists' labels: small headings in the body font. */
  h3 { margin: 4px 0 -4px; font: 600 14px/1.3 var(--font-body); }
  h2 + h3 { margin-top: 0; }
  .windows {
    list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 2px 14px; font-size: 14px;
  }
  .windows li { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; }
  .fishwin { grid-template-columns: max-content max-content minmax(0, 1fr); }
  .sc { font-family: var(--font-data); }
  .t { font-family: var(--font-data); }
  .r { font-weight: 600; }
  .l0 { color: var(--good); }
  .l1 { color: var(--warn); }
  .l2, .l3 { color: var(--bad); }
  .axis { display: flex; justify-content: space-between; margin-top: 4px; font-family: var(--font-data); font-size: 11px; color: var(--muted); }
  .readout { margin: 0; font-size: 14px; }
  .readout b { font-family: var(--font-data); font-weight: 500; }
  .legend { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 14px; font-size: 12.5px; color: var(--muted); }
  .legend span { display: flex; align-items: center; gap: 5px; }
  .legend i { display: inline-block; }
  .sw-dark { width: 14px; height: 10px; border-radius: 2px; background: color-mix(in srgb, var(--fg) 14%, transparent); }
  .sw-tide { width: 14px; border-top: 2px dashed color-mix(in srgb, var(--fg) 60%, transparent); }
  .sw-now { width: 0; height: 12px; border-left: 2px dotted color-mix(in srgb, var(--fg) 70%, transparent); }
  /* As the bars: a soft tint outside the chosen window, full strength inside it. */
  .sw-fish {
    width: 14px; height: 12px; border-radius: 2px 2px 0 0;
    background: linear-gradient(90deg, color-mix(in srgb, var(--accent) 35%, var(--surface)) 0 6px, transparent 6px 8px, var(--accent) 8px);
  }
  .keys {
    list-style: none; margin: 0; padding: 0; display: grid; grid-auto-flow: column; grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 4px 16px; font-size: 13.5px;
  }
  .keys b { font-family: var(--font-data); font-weight: 500; margin-right: 2px; }
  .msg { margin: 0; font-size: 13.5px; color: var(--muted); }
</style>
