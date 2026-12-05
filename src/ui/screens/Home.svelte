<!-- Home: where should I fish, and when? The time presets (sticky), the typed-values banner, the headline (go here, best
     time, better this week; the engine's verdict only when there is no forecast), the map, then the other spots ranked
     from 2 (every spot from 1 when the headline names none to go to). At 900 px and wider the headline and map sit beside the list,
     and stick below the preset row while it scrolls when the window is tall enough. -->
<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { SPOTS } from '../../engine/data';
  import { summary } from '../../engine/forecast';
  import Headline from '../components/Headline.svelte';
  import ManualBanner from '../components/ManualBanner.svelte';
  import MapView from '../components/MapView.svelte';
  import SpotCard from '../components/SpotCard.svelte';
  import TimePresets from '../components/TimePresets.svelte';
  import Verdict from '../components/Verdict.svelte';
  import { betterSlot, headline, homeReturn, rankMsg, type Better } from '../home';
  import { go } from '../router.svelte';
  import { app, locate, refresh, setWhen, useForecast } from '../store.svelte';
  import { slotWindow } from '../week';

  const chosen = $derived(Math.max(0, SPOTS.findIndex(s => s.id === app.spot)));
  const sum = $derived(summary(app.at, app.conds, app.ctx, { followNow: app.followNow, fish: '', spot: chosen, tideOverride: app.tideOverride }));
  const textOpts = $derived({ followNow: app.followNow, manual: app.source === 'manual', loading: app.loading, live: !!app.live });
  const h = $derived(headline(app.ranked, app.at, app.len, app.ctx, app.tideOverride));
  /* Week slots against week slots (spec section 5); not with typed values or without a live forecast. */
  const better = $derived(app.source === 'manual' || !app.live ? null : betterSlot(app.week, app.when, app.len, app.ranked[0]?.level ?? null, app.now));
  /* With a spot to go to, the list holds the rest from 2; otherwise (no forecast, or every spot turns Unsafe) all of them. */
  const listed = $derived(h.kind === 'go' ? app.ranked.slice(1) : app.ranked);
  /* While the first forecast loads, "No forecast loaded" would contradict the verdict's "Loading the forecast…". */
  const msg = $derived(app.loading && !app.live ? null : rankMsg(app.ranked, !!app.live));

  /* Open a spot; Home puts focus back on what opened it when it shows again. */
  function open(id: string, sel: string): void {
    homeReturn.sel = sel;
    app.spot = id;
    go('/spot/' + id);
  }

  /* The better line opens exactly the part of the day it names, at that spot, with that part as the window. */
  function onbetter(b: Extract<Better, { kind: 'better' }>): void {
    const p = slotWindow(b.day, b.slot), spot = SPOTS[b.si];
    homeReturn.sel = '.better button';
    app.len = p.len;
    app.spot = spot.id;
    setWhen(p.start, false);
    go('/spot/' + spot.id);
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

  /* The sticky preset row's height (not the time bar opened under it) keeps focused content from scrolling under it. */
  let barH = $state(0);
  $effect(() => {
    document.documentElement.style.scrollPaddingTop = barH + 'px';
    return () => { document.documentElement.style.scrollPaddingTop = ''; };
  });

  /* At 900 px and wider (and at least 760 px tall) the headline column sticks below the preset row, but only when it
     fits between the row and the tab bar (the 16 px gaps above and below, and main's 76 px room for the tab bar):
     a taller one (a long verdict, the typed-values banner on a short window) would be pushed under the row at the end
     of the list, so it scrolls with the page instead. */
  let mainH = $state(0), winH = $state(0);
  const fits = $derived(mainH > 0 && barH + 16 + mainH + 16 + 76 <= winH);

  onMount(() => {
    const sel = homeReturn.sel;
    homeReturn.sel = null;
    /* The better line may be gone on return (the window moved to the slot it named): the headline card instead (the go
       card, or the unsafe one), else See the week. */
    if (sel) void tick().then(() => (document.querySelector<HTMLElement | SVGElement>(sel) ?? (sel === '.better button' ? document.querySelector<HTMLElement>('.headline, .better a') : null))?.focus());
  });
</script>

<svelte:window bind:innerHeight={winH} />
<h2 class="sr-only">Forecast</h2>
<TimePresets sticky bind:rowH={barH} follow={h.kind === 'none' ? undefined : h.r.i} />
<div class="home" style:--bar-h="{barH}px">
  <div class="main" class:fits bind:offsetHeight={mainH}>
    {#if app.source === 'manual'}<ManualBanner hasLive={!!app.live} onforecast={useForecast} />{/if}
    {#if h.kind === 'none'}
      <Verdict s={sum} when={app.at} opts={textOpts} onretry={() => void refresh(true)} onmanual={() => go('/about')} />
    {/if}
    <Headline {h} {better} now={app.now} onopen={id => open(id, '.headline.go')} {onbetter} />
    <MapView conds={app.conds} ranked={app.ranked} selected={app.spot} gps={app.gps}
      onpick={id => open(id, `.map .mk[data-spot="${id}"]`)} onlocate={locate} />
  </div>
  <section class="ranked" aria-labelledby="h-rank">
    <h3 id="h-rank">{h.kind === 'go' ? 'Other spots' : 'Spots'}</h3>
    {#if msg}<p class="msg">{msg}</p>{/if}
    <ol class="cards">
      {#each listed as r, k (r.spot.id)}
        <li><SpotCard {r} rank={k + (h.kind === 'go' ? 2 : 1)} selected={r.spot.id === app.spot} gps={app.gps} onopen={id => open(id, `.cards .card[data-spot="${id}"]`)} /></li>
      {/each}
    </ol>
  </section>
</div>

<style>
  .home { display: flex; flex-direction: column; gap: 16px; padding: 16px; }
  .main { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
  .ranked { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
  h3 { margin: 6px 0 0; font-size: 24px; line-height: 1.05; }
  .msg { margin: 0; color: var(--muted); }
  .cards { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  @media (min-width: 900px) {
    .home { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); align-items: start; }
    h3 { margin-top: 0; }
  }
  /* On a wide screen tall enough to hold it, the headline and map stay in view below the sticky preset row while the
     list scrolls; on a shorter one they scroll as before. */
  @media (min-width: 900px) and (min-height: 760px) {
    .main.fits { position: sticky; top: calc(var(--bar-h, 0px) + 16px); }
  }
</style>
