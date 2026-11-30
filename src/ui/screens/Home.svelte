<!-- Home: where should I fish, and when? The time bar (sticky), the map, the verdict and the ranked spot cards.
     At 900 px and wider the map and verdict sit beside the list. -->
<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { activeWarnings } from '../../engine/conditions';
  import { SPOTS } from '../../engine/data';
  import { summary } from '../../engine/forecast';
  import MapView from '../components/MapView.svelte';
  import SpotCard from '../components/SpotCard.svelte';
  import TimeBar from '../components/TimeBar.svelte';
  import TimeRow from '../components/TimeRow.svelte';
  import Verdict from '../components/Verdict.svelte';
  import { homeReturn, rankMsg, rankedHeading, warnBanner, warnNote } from '../home';
  import { go } from '../router.svelte';
  import { app, locate, refresh, useForecast } from '../store.svelte';

  const chosen = $derived(Math.max(0, SPOTS.findIndex(s => s.id === app.spot)));
  const sum = $derived(summary(app.at, app.conds, app.ctx, { followNow: app.followNow, fish: app.fish, spot: chosen, tideOverride: app.tideOverride }));
  const textOpts = $derived({ followNow: app.followNow, manual: app.source === 'manual', loading: app.loading, live: !!app.live });
  const warning = $derived(warnBanner(activeWarnings(app.warn, app.at)));
  const note = $derived(warnNote(app.warnAt, app.live));
  const heading = $derived(rankedHeading(app.at, app.len));
  /* While the first forecast loads, "No forecast loaded" would contradict the verdict's "Loading the forecast…". */
  const msg = $derived(app.loading && !app.live ? null : rankMsg(app.ranked, !!app.live));

  /* Open a spot; Home puts focus back on what opened it when it shows again. */
  function open(id: string, sel: string): void {
    homeReturn.sel = sel;
    app.spot = id;
    go('/spot/' + id);
  }

  /* The compact row's readout: bring the full time bar back and put focus on its slider. */
  let tb: HTMLElement | undefined = $state();
  function toBar(): void {
    if (!tb) return;
    tb.scrollIntoView({ block: 'start' });
    tb.querySelector<HTMLElement>('[role=slider]')?.focus({ preventScroll: true });
  }

  /* The ranking can re-order under a focused card (a refresh, the clock): the keyed list moves the cards, which drops
     focus, so it is put back on the same spot's card. */
  let keep: string | null = null;
  $effect.pre(() => {
    void app.ranked;
    const a = document.activeElement;
    keep = a instanceof HTMLElement && a.matches('.cards .card') ? a.dataset.spot ?? null : null;
  });
  $effect(() => {
    void app.ranked;
    if (!keep) return;
    const el = document.querySelector<HTMLElement>(`.cards .card[data-spot="${keep}"]`);
    if (el && document.activeElement !== el) el.focus({ preventScroll: true });
    keep = null;
  });

  /* The sticky row's height keeps focused content from scrolling under it. */
  let barH = $state(0);
  $effect(() => {
    document.documentElement.style.scrollPaddingTop = barH + 'px';
    return () => { document.documentElement.style.scrollPaddingTop = ''; };
  });

  onMount(() => {
    const sel = homeReturn.sel;
    homeReturn.sel = null;
    if (sel) void tick().then(() => document.querySelector<HTMLElement | SVGElement>(sel)?.focus());
  });
</script>

<h2 class="sr-only">Forecast</h2>
<div bind:this={tb}><TimeBar split /></div>
<div class="bar" bind:offsetHeight={barH}><TimeRow onreadout={toBar} /></div>
<div class="home">
  <div class="main">
    <MapView conds={app.conds} ranked={app.ranked} selected={app.spot} gps={app.gps}
      onpick={id => open(id, `.map .mk[data-spot="${id}"]`)} onlocate={locate} />
    <Verdict s={sum} when={app.at} opts={textOpts} {warning} {note} manual={app.source === 'manual'} hasLive={!!app.live}
      onshow={id => open(id, `.cards .card[data-spot="${id}"]`)} onretry={() => void refresh(true)} onmanual={() => go('/about')} onforecast={useForecast} />
  </div>
  <section class="ranked" aria-labelledby="h-rank">
    <h3 id="h-rank">{heading}</h3>
    {#if msg}<p class="msg">{msg}</p>{/if}
    <ol class="cards">
      {#each app.ranked as r, k (r.spot.id)}
        <li><SpotCard {r} rank={k + 1} selected={r.spot.id === app.spot} onopen={id => open(id, `.cards .card[data-spot="${id}"]`)} /></li>
      {/each}
    </ol>
  </section>
</div>

<style>
  .bar { position: sticky; top: 0; z-index: 10; }
  .home { display: flex; flex-direction: column; gap: 16px; padding: 16px; }
  .main { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
  .ranked { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
  h3 { margin: 6px 0 0; font-size: 24px; line-height: 1.05; }
  .msg { margin: 0; color: var(--muted); }
  .cards { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
  @media (min-width: 900px) {
    .home { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); align-items: start; }
    h3 { margin-top: 0; }
  }
</style>
