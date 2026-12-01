<!-- Every fish (legacy renderGrid, with the Seasons tab's level for the month): its picture and names, how strongly it is
     in season in the picked month, and its best spot at the chosen time among the spots rated Good or Fair. The month
     chips (legacy Seasons tab) start at the chosen time's month; picking one changes the season column and, among fish
     with the same score (all of them without a forecast), the order (fishOrder). A row opens the fish. -->
<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { bestPerFish } from '../../engine/forecast';
  import { labelOf } from '../../engine/species';
  import { fmtWhen, MONTHS } from '../../engine/time';
  import Badge from '../components/Badge.svelte';
  import FishPic from '../components/FishPic.svelte';
  import MonthChips from '../components/MonthChips.svelte';
  import { fishOrder, fishReturn, NEEDS_FORECAST, NO_SPOT, seasonOf } from '../fishview';
  import { app } from '../store.svelte';

  /* bestPerFish cannot tell "no forecast" from "no Good or Fair spot", so the list checks for any rating itself. */
  const hasForecast = $derived(app.conds.some(c => c.rating));
  /* null follows the chosen time's month. */
  let picked = $state<number | null>(null);
  const month = $derived(picked ?? app.at.month);
  const scored = $derived(bestPerFish(app.conds, app.at, app.tideOverride));
  const best = $derived(fishOrder(scored, month));

  let list: HTMLElement | undefined = $state();
  /* Coming back from a fish puts focus back on its row. */
  onMount(() => {
    const id = fishReturn.id;
    fishReturn.id = null;
    if (id) void tick().then(() => list?.querySelector<HTMLElement>(`.fishcard[data-fish="${id}"]`)?.focus());
  });
</script>

<section class="fishlist" aria-labelledby="h-fishlist">
  <div class="head">
    <h2 id="h-fishlist">Fish</h2>
    <p class="when">{fmtWhen(app.at)}</p>
  </div>
  <p class="intro">
    {#if hasForecast}Each fish's best spot at this time, among the spots rated Good or Fair, and how strongly it is in
      season in {MONTHS[month - 1]}.{:else}How strongly each fish is in season in {MONTHS[month - 1]}.{/if}
    Tap a fish for its season and best days.
  </p>
  <MonthChips {month} onpick={m => { picked = m; }} label="Season month" />
  <ol class="rows" bind:this={list}>
    {#each best as b (b.sp.id)}
      {@const s = seasonOf(b.sp, month)}
      <li>
        <a class="fishcard" href="#/fish/{b.sp.id}" data-fish={b.sp.id}>
          <FishPic id={b.sp.id} width={64} height={32} />
          <span class="text">
            <span class="sname">{b.sp.name} <span class="pt">{b.sp.pt}</span></span>
            <span class="season {s.cls || 'lk0'}">{s.value === null ? 'No season data' : s.word + ' in ' + MONTHS[month - 1].slice(0, 3)}</span>
          </span>
          {#if b.score !== null}
            <span class="score {labelOf(b.score)[0]}"><span class="sr-only">{'Score '}</span><span class="num">{b.score}</span><small>{labelOf(b.score)[1]}</small></span>
          {:else}
            <span></span>
          {/if}
          <svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
          {#if b.spot && b.level !== null}
            <span class="best"><span class="sr-only">{'Best spot: '}</span><span class="spotname">{b.spot.name}</span> <Badge level={b.level} /></span>
          {:else}
            <span class="nospot">{hasForecast ? NO_SPOT : NEEDS_FORECAST}</span>
          {/if}
        </a>
      </li>
    {/each}
  </ol>
</section>

<style>
  .fishlist { display: flex; flex-direction: column; gap: 10px; padding: 16px; }
  .head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
  h2 { font-size: 24px; }
  .when { margin: 0; font: 500 13px var(--font-data); color: var(--muted); }
  .intro { margin: 0; font-size: 14px; color: var(--muted); }
  .rows { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
  .fishcard {
    display: grid; grid-template-columns: 64px minmax(0, 1fr) auto 16px; gap: 6px 12px; align-items: center;
    min-height: 44px; padding: 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface);
    color: var(--fg); text-decoration: none;
  }
  .fishcard:hover { border-color: var(--accent); }
  .text { display: flex; flex-direction: column; min-width: 0; }
  .sname { font-weight: 600; }
  .pt { font-weight: 400; color: var(--muted); font-size: 13px; }
  .season { font-size: 12.5px; font-weight: 600; }
  .season.lk2 { color: var(--accent); }
  .season.lk1 { color: color-mix(in srgb, var(--accent) 60%, var(--muted)); }
  .season.lk0 { color: var(--muted); }
  .score { display: flex; flex-direction: column; align-items: flex-end; line-height: 1.1; }
  .num { font: 500 20px var(--font-data); }
  .score small { font: 600 11.5px/1.3 var(--font-body); color: var(--muted); }
  .score.lk2 small, .score.lk1 small { color: var(--accent); }
  .chev { width: 16px; height: 16px; fill: none; stroke: var(--muted); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .best, .nospot { grid-column: 2 / -1; font-size: 14px; }
  .best { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; }
  .spotname { font-weight: 500; }
  .nospot { color: var(--muted); }
</style>
