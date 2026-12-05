<!-- When to fish, in one tap: Now, Dawn, Dusk and Tomorrow, then the chosen window. "Other time…" opens the full time
     bar (day strip, scrubber, date and window length) below the row; Escape closes it and returns focus to the button.
     On Home (no spotId) the bar's strip follows the spot the headline names (`follow`); with a spotId it is that spot's.
     `sticky` (Home): only the preset row sticks to the top, its height in `rowH`; the open bar scrolls with the page. -->
<script lang="ts">
  import { tick } from 'svelte';
  import { SPOTS } from '../../engine/data';
  import { announce } from '../a11y';
  import { app, setNow, setPrefs, setWhen } from '../store.svelte';
  import { activePreset, spokenAt, stripSpot, sunPresetStart, tomorrowDawn, windowText } from '../timebar';
  import TimeBar from './TimeBar.svelte';

  let { spotId, follow, sticky = false, rowH = $bindable(0) }: { spotId?: string; follow?: number; sticky?: boolean; rowH?: number } = $props();

  const uid = 'tp' + Math.random().toString(36).slice(2, 8);
  const fixed = $derived(spotId ? SPOTS.findIndex(s => s.id === spotId) : -1);
  const chosen = $derived(Math.max(0, SPOTS.findIndex(s => s.id === app.spot)));
  const readout = $derived(windowText(app.when, app.len));
  /* The preset the window is, worked out the same way the buttons set it, so at most one shows pressed. */
  const active = $derived(activePreset(app.when, app.len, app.followNow, app.now, SPOTS[chosen]));

  let other = $state(false);
  let otherBtn: HTMLButtonElement | undefined = $state();

  /* Say where the time went, in the slider's words (the strip's spot as the time bar would show it). */
  async function said(): Promise<void> {
    await tick();
    announce(spokenAt(app.when, stripSpot(fixed, follow, app.ranked, chosen), app.ctx, app.tideOverride));
  }

  function now(): void {
    setNow();
    void said();
  }

  /* Legacy setTimeFor on the chosen day: the sun at the chosen spot; a 3 h window. */
  function sunAt(which: 'dawn' | 'dusk'): void {
    setPrefs({ len: 3 });
    setWhen(sunPresetStart(app.when, SPOTS[chosen], which));
    void said();
  }

  function tomorrow(): void {
    setPrefs({ len: 3 });
    setWhen(tomorrowDawn(app.now, SPOTS[chosen]));
    void said();
  }

  /* Escape closes the full bar (the window popover handles its own Escape first) and doesn't reach a sheet around it. */
  function onkeydown(e: KeyboardEvent): void {
    if (e.key !== 'Escape' || !other) return;
    e.preventDefault();
    e.stopPropagation();
    other = false;
    otherBtn?.focus();
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="presets" class:sticky {onkeydown}>
  <div class="row" bind:offsetHeight={rowH}>
    <div class="quick" role="group" aria-label="Time">
      <button type="button" class="pill" aria-pressed={active === 'now'} onclick={now}>Now</button>
      <button type="button" class="pill" aria-pressed={active === 'dawn'} onclick={() => sunAt('dawn')}>Dawn</button>
      <button type="button" class="pill" aria-pressed={active === 'dusk'} onclick={() => sunAt('dusk')}>Dusk</button>
      <button type="button" class="pill" aria-pressed={active === 'tomorrow'} onclick={tomorrow}>Tomorrow</button>
      <button type="button" class="pill" bind:this={otherBtn} aria-expanded={other} aria-controls={uid}
        onclick={() => { other = !other; }}>Other time…</button>
      <!-- In the same wrapping flow as the buttons, so it shares their last line when there is room. -->
      <p class="readout">{readout}</p>
    </div>
  </div>
  {#if other}
    <div id={uid} class="other"><TimeBar {spotId} {follow} /></div>
  {/if}
</div>

<style>
  .presets { background: var(--surface); border-bottom: 1px solid var(--line); }
  .row { padding: 8px 16px; }
  .quick { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 6px; min-width: 0; max-width: 100%; }
  .pill[aria-expanded='true'] { border-color: var(--accent); }
  .pill[aria-pressed='true'] { background: var(--accent); border-color: var(--accent); color: var(--accent-ink); }
  .readout { margin: 0 0 0 6px; font-family: var(--font-data); font-size: 13.5px; font-weight: 500; white-space: nowrap; }
  .other { border-top: 1px solid var(--line); }
  .other :global(.timebar) { border-bottom: 0; }
  /* Sticky: the wrapper drops out of the layout so the row sticks for the whole page, not only within the wrapper. */
  .presets.sticky { display: contents; }
  .sticky .row { position: sticky; top: 0; z-index: 10; background: var(--surface); border-bottom: 1px solid var(--line); }
  .sticky .other { border-top: 0; }
  .sticky .other :global(.timebar) { border-bottom: 1px solid var(--line); }
</style>
