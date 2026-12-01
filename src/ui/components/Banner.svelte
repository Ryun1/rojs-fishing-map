<script lang="ts">
  import type { Snippet } from 'svelte';

  /* A full-width message under the top bar. Not a live region itself: callers announce() what needs saying. */
  let { tone = 'info', children, ondismiss }: { tone?: 'info' | 'warn' | 'bad'; children: Snippet; ondismiss?: () => void } = $props();
</script>

<div class="banner {tone}">
  <p>{@render children()}</p>
  {#if ondismiss}
    <button type="button" class="x" aria-label="Dismiss" onclick={ondismiss}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
    </button>
  {/if}
</div>

<style>
  .banner {
    display: flex; align-items: flex-start; gap: 8px; margin: 12px 16px 0; padding: 10px 12px; border-radius: 10px;
    border: 1px solid var(--line); border-left: 4px solid var(--accent); background: var(--surface); font-size: 14px;
  }
  .warn { border-left-color: var(--warn); }
  .bad { border-left-color: var(--bad); }
  p { margin: 0; flex: 1; }
  .x { flex-shrink: 0; width: 44px; height: 44px; margin: -10px -12px -10px 0; background: none; border: 0; color: var(--muted); cursor: pointer; }
  svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
</style>
