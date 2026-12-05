<!-- One spot (legacy detailHtml, renderRank and renderBest), answer first: the header with the back link, the time pill,
     the window's rating and the answer line (fishable, and the best time; when Unsafe, the worst reason), then the
     warnings, the spot's hazard note, the day, the conditions, the likely fish, and folded away why it has that rating
     at the chosen time, the spot notes and the limits. An unknown spot id goes home. -->
<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { SPOTS } from '../../engine/data';
  import { rankAt } from '../../engine/species';
  import { hm } from '../../engine/time';
  import Badge from '../components/Badge.svelte';
  import CondTiles from '../components/CondTiles.svelte';
  import DayTimeline from '../components/DayTimeline.svelte';
  import FishRow from '../components/FishRow.svelte';
  import TimePresets from '../components/TimePresets.svelte';
  import Warnings from '../components/Warnings.svelte';
  import WhyCard from '../components/WhyCard.svelte';
  import { homeReturn } from '../home';
  import { cameFrom, go, route } from '../router.svelte';
  import { condTiles, fishNote, fishShown, forecastEnd, LIMITS_NOTE, limitsLines, mapsUrl, placeLine, SEASON_ALONE, spotAnswer } from '../spot';
  import { app } from '../store.svelte';
  import { windowText } from '../timebar';

  const i = $derived(SPOTS.findIndex(s => s.id === route.id));
  const spot = $derived(i >= 0 ? SPOTS[i] : null);

  $effect(() => {
    if (!spot) go('/', { replace: true });
    else if (app.spot !== spot.id) app.spot = spot.id;
  });

  const c = $derived(i >= 0 ? app.conds[i] : null);
  const rated = $derived(!!c && !!c.raw && !!c.rating);
  /* The badge shows the window's level, as the Home card that opened this spot does. */
  const answer = $derived(spot ? spotAnswer(spot, i, app.at, app.len, app.ctx, app.tideOverride, app.now) : { level: null, line: '', why: null });
  const tiles = $derived(spot && c ? condTiles(spot, c, app.at, app.tideOverride) : []);
  const fish = $derived(spot && c ? rankAt(spot, c, app.at, app.tideOverride) : []);
  const note = $derived(spot && c ? fishNote(spot, c) : null);
  /* By default the fish that are Possible or better (at least the top three, and any with its breakdown open); "Show
     all" lists every fish until another spot opens. */
  let allFor = $state<string | null>(null);
  const showAll = $derived(!!spot && allFor === spot.id);
  const few = $derived(fishShown(fish, app.openFish));
  const shown = $derived(showAll ? fish : few);
  const end = $derived(app.live && app.source !== 'manual' ? forecastEnd(app.live) : null);
  const readout = $derived(windowText(app.when, app.len));

  /* The time pill opens the time presets for this spot below the header (their "Other time…" opens the full time bar). */
  let sheet = $state(false);
  let pill: HTMLButtonElement | undefined = $state();
  function onkeydown(e: KeyboardEvent): void {
    if (e.key !== 'Escape' || !sheet) return;
    e.preventDefault();
    sheet = false;
    pill?.focus();
  }

  let whyOpen = $state(false);
  let aboutOpen = $state(false);
  let limitsOpen = $state(false);

  function toggleFish(id: string): void {
    app.openFish[id] = !app.openFish[id];
  }

  /* Opened from the week or a fish's page, the back link says "Back" and steps back to that screen. Otherwise it goes
     back to Home, with focus on what opened this spot (or its card, or the headline when it names this spot), stepping
     back in history when Home is the entry before this one, so the back link and the browser's Back leave the same history. */
  const from = cameFrom();
  const backToPrev = from === 'week' || from === 'fish';
  function back(e: MouseEvent): void {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (backToPrev) { history.back(); return; }
    if (spot && !homeReturn.sel) homeReturn.sel = `.cards .card[data-spot="${spot.id}"], .headline.go[data-spot="${spot.id}"]`;
    if (cameFrom() === 'home') history.back(); else go('/');
  }

  let heading: HTMLElement | undefined = $state();
  onMount(() => {
    window.scrollTo(0, 0);
    void tick().then(() => heading?.focus({ preventScroll: true }));
  });
</script>

{#if spot && c}
  <article class="spot" aria-labelledby="spot-name">
    <header class="head">
      <div class="toprow">
        <a class="back" href={backToPrev ? '#/' + from : '#/'} onclick={back}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>{backToPrev ? 'Back' : 'Forecast'}</a>
        <button type="button" class="when" bind:this={pill} aria-expanded={sheet} aria-controls="spot-time"
          aria-label={readout + ', change the time'} onclick={() => { sheet = !sheet; }} {onkeydown}>
          <span>{readout}</span>
          <svg class:open={sheet} viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
        </button>
      </div>
      <h1 id="spot-name" class="name" tabindex="-1" bind:this={heading}>
        {spot.name}
        {#if answer.level !== null}<span class="sr-only">{'Fishability: '}</span>{/if}<Badge level={answer.level} />
      </h1>
      <p class="place">{spot.place} · {placeLine(spot)} · <a href={mapsUrl(spot)} target="_blank" rel="noopener">open in Maps<span class="sr-only"> (opens in a new tab)</span></a></p>
      <p class="answer">{answer.line}{#if answer.why}<span class="why">{' · ' + answer.why}</span>{/if}</p>
      {#if answer.level === null}
        <p class="place">{end ? 'The forecast runs to ' + end + '. ' : ''}<button type="button" class="linkbtn" onclick={() => go('/about')}>Enter conditions by hand</button></p>
      {/if}
      {#if sheet}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div id="spot-time" class="sheet" {onkeydown}><TimePresets spotId={spot.id} /></div>
      {/if}
    </header>

    <div class="body">
      <Warnings inline />
      {#if spot.hazard}<p class="hazard">{spot.hazard}</p>{/if}
      <DayTimeline {spot} {i} fishId={fish[0]?.sp.id ?? ''} />

      <section class="cond" aria-labelledby="h-cond">
        <h2 id="h-cond">Conditions</h2>
        <CondTiles {tiles} />
      </section>

      <section class="fish" aria-labelledby="h-fish">
        <h2 id="h-fish">Likely fish at {hm(app.at.t)}</h2>
        {#if note}
          <p class="fishnote" class:unsafe={note.unsafe}>{#if note.unsafe}<strong>Stay off the rocks.</strong>{' '}{/if}{note.text}</p>
        {/if}
        {#if !rated}<p class="fishnote">{SEASON_ALONE}</p>{/if}
        <ol class="fishlist" id="spot-fish">
          {#each shown as x (x.sp.id)}
            <FishRow sp={x.sp} r={x.r} month={app.at.month} open={!!app.openFish[x.sp.id]} ontoggle={() => toggleFish(x.sp.id)} />
          {/each}
        </ol>
        {#if few.length < fish.length}
          <button type="button" class="allfish" aria-expanded={showAll} aria-controls="spot-fish"
            onclick={() => { allFor = showAll ? null : spot.id; }}>{showAll ? 'Show fewer fish' : 'Show all ' + fish.length + ' fish'}</button>
        {/if}
      </section>

      <section class="more" aria-label={'More about ' + spot.name}>
        <button type="button" aria-expanded={whyOpen} aria-controls="spot-why" onclick={() => { whyOpen = !whyOpen; }}>
          Why this rating?<svg class:open={whyOpen} viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg></button>
        {#if whyOpen}
          <div id="spot-why" class="panel"><WhyCard {spot} {c} when={app.at} {end} hideHazard onmanual={() => go('/about')} /></div>
        {/if}
        <button type="button" aria-expanded={aboutOpen} aria-controls="spot-about" onclick={() => { aboutOpen = !aboutOpen; }}>
          About this spot<svg class:open={aboutOpen} viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg></button>
        {#if aboutOpen}
          <div id="spot-about" class="panel"><p>{spot.note} {spot.depth}</p></div>
        {/if}
        <button type="button" aria-expanded={limitsOpen} aria-controls="spot-limits" onclick={() => { limitsOpen = !limitsOpen; }}>
          Limits used here<svg class:open={limitsOpen} viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg></button>
        {#if limitsOpen}
          <div id="spot-limits" class="panel">
            <p>{#each limitsLines(spot) as l, k (k)}{#if k}<br />{/if}{l}{/each}</p>
            <p class="fine">{LIMITS_NOTE}</p>
          </div>
        {/if}
      </section>
    </div>
  </article>
{/if}

<style>
  .head {
    display: flex; flex-direction: column; gap: 6px; padding: 8px 16px 12px;
    background: var(--surface); border-bottom: 1px solid var(--line);
  }
  .toprow { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; }
  .back {
    display: flex; align-items: center; gap: 4px; min-height: 44px; flex: none;
    color: var(--accent); text-decoration: none; font-weight: 600; font-size: 14px;
  }
  .back svg { width: 18px; height: 18px; }
  .when {
    position: relative; display: flex; align-items: center; gap: 6px; min-width: 0; min-height: 44px; padding: 0 12px;
    border-radius: 999px; border: 1px solid var(--line); background: var(--bg); cursor: pointer;
    font: 500 13px var(--font-data);
  }
  .when span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .when svg { width: 12px; height: 12px; flex: none; }
  svg { fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
  svg.open { transform: rotate(180deg); }
  .name {
    display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px;
    font-size: 36px; line-height: 1;
  }
  .name:focus { outline: none; }
  .name :global(.badge) { font-size: 14px; padding: 2px 12px; }
  .place { margin: 0; font-size: 13.5px; color: var(--muted); }
  .answer { margin: 2px 0 0; font: 600 17px/1.3 var(--font-body); }
  .answer .why { font-weight: 400; font-size: 15px; }
  .linkbtn {
    padding: 0; border: 0; background: none; color: var(--accent); font: 600 13.5px var(--font-body);
    text-decoration: underline; text-underline-offset: 3px; cursor: pointer; min-height: 24px;
  }
  .sheet { margin: 4px -16px -12px; border-top: 1px solid var(--line); }
  .sheet :global(.presets) { border-bottom: 0; }

  .body { display: flex; flex-direction: column; gap: 18px; padding: 16px; }
  .hazard { margin: 0; padding: 6px 10px; border-left: 3px solid var(--warn); font-size: 13.5px; }
  .cond, .fish { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
  h2 { font-size: 22px; line-height: 1; }
  .fishnote { margin: 0; padding: 8px 12px; border-radius: 8px; border-left: 3px solid var(--warn); background: var(--surface); font-size: 14px; }
  .fishnote.unsafe { border: 1px solid var(--bad); border-left-width: 3px; background: color-mix(in srgb, var(--bad) 12%, var(--surface)); }
  .fishnote strong { color: var(--bad); }
  .fishlist { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  .allfish {
    align-self: flex-start; min-height: 44px; padding: 0 16px; border-radius: 999px; border: 1px solid var(--line);
    background: var(--surface); color: var(--accent); font: 600 14px var(--font-body); cursor: pointer;
  }

  .more { display: flex; flex-direction: column; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); }
  .more button {
    display: flex; justify-content: space-between; align-items: center; min-height: 48px; padding: 0 14px;
    border: 0; background: none; color: var(--fg); font: 600 14.5px var(--font-body); cursor: pointer; text-align: left;
  }
  .more .panel + button, .more button + button { border-top: 1px solid var(--line); }
  .more button svg { width: 16px; height: 16px; stroke: var(--muted); stroke-width: 2; flex: none; }
  .panel { padding: 0 14px 12px; font-size: 14px; }
  .panel p { margin: 0 0 6px; }
  .fine { font-size: 12.5px; color: var(--muted); }
  /* Inside the fold the card drops its own box. */
  #spot-why :global(.why-card) { padding: 0; border: 0; background: none; }

  @media (prefers-reduced-motion: no-preference) {
    .spot { animation: slide-in 0.2s ease-out; }
    svg { transition: transform 0.2s ease; }
  }
  @keyframes slide-in {
    from { transform: translateX(24px); opacity: 0; }
    to { transform: none; opacity: 1; }
  }
</style>
