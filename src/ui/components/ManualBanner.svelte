<!-- "Using your own conditions": shown above the headline (or the verdict) on Home while typed values are in use. -->
<script lang="ts">
  let { hasLive, onforecast }: {
    /** A forecast is loaded (the button then goes back to it). */
    hasLive: boolean;
    onforecast: () => void;
  } = $props();
</script>

<div class="note-box manual">
  <p><strong>Using your own conditions.</strong> Every spot is rated from the values you entered by hand.</p>
  <button type="button" class="ghost" onclick={onforecast}>{hasLive ? 'Use the forecast again' : 'Load the forecast'}</button>
</div>

<style>
  .note-box {
    display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin: 0; padding: 10px 12px; border-radius: 10px;
    border: 1px solid var(--line); border-left: 4px solid var(--accent); background: var(--surface); font-size: 14px;
  }
  .note-box p { flex: 1 1 200px; margin: 0; }
  .ghost {
    min-height: 44px; padding: 0 16px; border-radius: 6px; border: 1px solid var(--accent); background: transparent;
    color: var(--accent); font: 600 14px var(--font-body); cursor: pointer;
  }
</style>
