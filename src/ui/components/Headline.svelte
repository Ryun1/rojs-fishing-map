<!-- The answer first (spec sections 5 and 5a): where to go now, from the top-ranked spot, with its best time and top
     two fish; or, when even that spot turns Unsafe in the window, a red "Stay off the rocks" card. Under either card, the
     better-this-week line (hidden with typed values or no live forecast: `better` is null) and, always, a link to the
     week. In the 'none' state only that link is drawn: Home shows the Verdict above it. -->
<script lang="ts">
  import { bestText, type Better, type Headline } from '../home';
  import Badge from './Badge.svelte';

  let { h, better, now, onopen, onbetter }: {
    h: Headline;
    better: Better | null;
    /** Wall clock (UTC ms): the best time's day word is relative to today. */
    now: number;
    onopen: (id: string) => void;
    onbetter: (b: Extract<Better, { kind: 'better' }>) => void;
  } = $props();

  /* Two lines: the best time first (the decision), then the fish. No best time: only the fish line. */
  const best = $derived(h.kind === 'go' && h.best ? bestText(h.r.level as number, h.best, now) : '');
  const fish = $derived(h.kind === 'go' ? 'Top fish: ' + h.fish.join(', ') : '');

  /* The whole card is a link to the spot (like a spot card), so a plain click opens it in place. */
  function onclick(e: MouseEvent): void {
    if (h.kind !== 'go' || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onopen(h.r.spot.id);
  }
</script>

{#if h.kind === 'go'}
  <a class="headline go" href="#/spot/{h.r.spot.id}" data-spot={h.r.spot.id} {onclick}>
    <p class="eyebrow">Go to</p>
    <h3>{h.r.spot.name}<Badge level={h.r.level} /></h3>
    <div class="lines">
      {#if best}<p class="best">{best}</p>{/if}
      <p class="fish">{fish}</p>
    </div>
  </a>
{:else if h.kind === 'unsafe'}
  <section class="headline bad" tabindex="-1" aria-labelledby="h-headline">
    <p class="eyebrow">{h.allRated ? 'Every spot turns Unsafe in this window' : 'Every rated spot turns Unsafe in this window'}</p>
    <h3 id="h-headline">Stay off the rocks</h3>
    {#if h.r.worstWhy}<p>{h.r.worstWhy}</p>{/if}
    {#if h.fishable}<p class="msg">{h.r.spot.name + ' is ' + h.fishable}</p>{/if}
  </section>
{/if}

<p class="better">
  {#if better && h.kind !== 'none'}
    {#if better.kind === 'better'}
      <button type="button" class="linkbtn" onclick={() => onbetter(better)}>{better.label}</button>
    {:else}
      <span>Nothing better later this week</span>
    {/if}
  {/if}
  <a class="linkbtn" href="#/week">See the week</a>
</p>

<style>
  .headline {
    display: flex; flex-direction: column; gap: 8px; padding: 16px; border-radius: 10px; border: 1px solid var(--line);
    background: var(--surface); box-shadow: inset 4px 0 0 var(--accent); color: var(--fg); text-decoration: none;
  }
  a.headline:hover { border-color: var(--accent); }
  .headline.bad { box-shadow: inset 4px 0 0 var(--bad); }
  .headline.bad:focus { outline: none; }
  .eyebrow { margin: 0; font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--muted); font-weight: 600; }
  .bad .eyebrow { color: var(--bad); }
  h3 { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; margin: 0; font-size: 32px; line-height: 1; overflow-wrap: anywhere; }
  .bad h3 { font-size: 30px; line-height: 1.05; }
  h3 :global(.badge) { font-size: 14px; padding: 2px 12px; }
  p { margin: 0; }
  .msg { color: var(--muted); }
  .lines { display: flex; flex-direction: column; gap: 2px; }
  .best { font-weight: 600; color: var(--fg); }
  .fish { color: var(--muted); }
  .better { display: flex; flex-wrap: wrap; align-items: center; gap: 0 16px; margin: -8px 0 0; font-size: 14px; }
  .better span { color: var(--muted); }
  .linkbtn {
    display: inline-flex; align-items: center; min-height: 44px; padding: 0; border: 0; background: none; color: var(--accent);
    font: 600 14px var(--font-body); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; text-align: left;
  }
</style>
