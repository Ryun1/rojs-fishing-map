<!-- One fish: its names and peak months, its season by month (legacy Seasons tab, for this fish) with the legacy caveat
     and source, and the best spot for it at the chosen time. The month starts at the chosen time's month; picking another
     changes only this page and is forgotten on leaving it. An unknown fish goes to the list. -->
<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { SPECIES } from '../../engine/data';
  import { bestPerFish } from '../../engine/forecast';
  import { LEVELS } from '../../engine/conditions';
  import { peakText } from '../../engine/species';
  import { hm } from '../../engine/time';
  import FishPic from '../components/FishPic.svelte';
  import SeasonSpark from '../components/SeasonSpark.svelte';
  import { CAVEAT, CAVEAT_LEAD, fishReturn, NEEDS_FORECAST, NO_SPOT, SOURCE } from '../fishview';
  import { cameFrom, go, route } from '../router.svelte';
  import { app } from '../store.svelte';

  const sp = $derived(SPECIES.find(s => s.id === route.id) ?? null);

  $effect(() => { if (!sp) go('/fish', { replace: true }); });

  /* The picked month belongs to this fish's page: forget it on leaving, or on moving to another fish. */
  $effect(() => {
    void route.id;
    return () => { app.smonth = null; };
  });

  /* bestPerFish cannot tell "no forecast" from "no Good or Fair spot", so check for any rating first. */
  const hasForecast = $derived(app.conds.some(c => c.rating));
  const best = $derived(sp && hasForecast ? bestPerFish(app.conds, app.at, app.tideOverride).find(b => b.sp.id === sp.id) ?? null : null);

  const month = $derived(app.smonth ?? app.at.month);

  /* Back to the list, with focus on this fish's row. Steps back in history when the list opened this page. */
  function back(e: MouseEvent): void {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (sp) fishReturn.id = sp.id;
    if (cameFrom() === 'fish') history.back(); else go('/fish');
  }

  let heading: HTMLElement | undefined = $state();
  onMount(() => {
    window.scrollTo(0, 0);
    void tick().then(() => heading?.focus({ preventScroll: true }));
  });
</script>

{#if sp}
  <article class="fishdetail" aria-labelledby="fish-name">
    <a class="back" href="#/fish" onclick={back}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>All fish</a>
    <header class="head">
      <FishPic id={sp.id} width={112} height={56} />
      <div>
        <h2 id="fish-name" tabindex="-1" bind:this={heading}>{sp.name}</h2>
        <p class="pt">{sp.pt}</p>
        <p class="peak">{peakText(sp)}</p>
        <p class="bestnow">
          {#if !hasForecast}{NEEDS_FORECAST}
          {:else if best?.spot && best.level !== null}Best spot at {hm(app.at.t)}: <a href="#/spot/{best.spot.id}">{best.spot.name}</a> · {LEVELS[best.level]}
          {:else}{NO_SPOT}{/if}
        </p>
      </div>
    </header>

    <section class="card" aria-labelledby="h-season">
      <h3 id="h-season">Season</h3>
      <p class="note">How strongly it is in season, month by month, across the island. Pick a month, or tap a bar.</p>
      <SeasonSpark {sp} {month} onpick={m => { app.smonth = m; }} />
      <p class="hazard"><b>{CAVEAT_LEAD}</b> {CAVEAT}</p>
      <p class="source">{SOURCE}</p>
    </section>
  </article>
{/if}

<style>
  .fishdetail { display: flex; flex-direction: column; gap: 12px; padding: 8px 16px 16px; }
  .back {
    align-self: flex-start; display: flex; align-items: center; gap: 4px; min-height: 44px;
    color: var(--accent); text-decoration: none; font-weight: 600; font-size: 14px;
  }
  .back svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .head { display: flex; align-items: center; gap: 14px; }
  h2 { font-size: 28px; }
  h2:focus { outline: none; }
  h2:focus-visible { outline: 2px solid var(--accent); }
  .pt, .peak { margin: 0; color: var(--muted); font-size: 14px; }
  .bestnow { margin: 4px 0 0; font-size: 14px; display: flex; flex-wrap: wrap; align-items: center; gap: 0 4px; }
  .bestnow a { display: inline-flex; align-items: center; min-height: 44px; color: var(--accent); font-weight: 600; }
  .peak { font-family: var(--font-data); font-size: 13px; }
  .card {
    display: flex; flex-direction: column; gap: 10px; padding: 14px;
    border-radius: 10px; border: 1px solid var(--line); background: var(--surface);
  }
  h3 { font-size: 20px; }
  .note { margin: 0; font-size: 14px; color: var(--muted); }
  .hazard { margin: 0; border-left: 3px solid var(--warn); padding: 4px 10px; font-size: 13.5px; }
  .source { margin: 0; color: var(--muted); font-size: 12.5px; }
</style>
