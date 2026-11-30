<!-- The compact time row that stays at the top of Home while the page scrolls: the chosen window and the window/fish
     popover. Tapping the window brings the full time bar back into view and puts focus on its slider. -->
<script lang="ts">
  import { app } from '../store.svelte';
  import { windowText } from '../timebar';
  import WindowPopover from './WindowPopover.svelte';

  let { onreadout }: { onreadout: () => void } = $props();
  const readout = $derived(windowText(app.when, app.len));
</script>

<div class="timerow">
  <button type="button" class="when" aria-label={readout + ', change the time'} onclick={onreadout}><span class="readout">{readout}</span></button>
  <WindowPopover />
</div>

<style>
  .timerow {
    display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 4px 16px;
    background: var(--surface); border-bottom: 1px solid var(--line);
  }
  .when {
    display: flex; align-items: center; min-width: 0; min-height: 44px; padding: 0 4px; margin-left: -4px;
    border: 0; border-radius: 6px; background: none; cursor: pointer;
  }
  .readout {
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    font-family: var(--font-data); font-size: 13.5px; font-weight: 500;
    text-decoration: underline dotted color-mix(in srgb, var(--fg) 45%, transparent); text-underline-offset: 4px;
  }
  .timerow > :global(:last-child) { flex: 0 1 auto; }
</style>
