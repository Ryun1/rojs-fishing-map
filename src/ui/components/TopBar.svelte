<script lang="ts">
  import StatusPill from './StatusPill.svelte';
</script>

<header class="top">
  <div class="name">
    <span class="eyebrow">Pico, Azores</span>
    <h1>Pico Fishing Forecast</h1>
  </div>
  <StatusPill />
</header>

<style>
  .top {
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
    padding: max(14px, env(safe-area-inset-top, 0px)) max(16px, env(safe-area-inset-right, 0px)) 10px max(16px, env(safe-area-inset-left, 0px));
    background: var(--surface);
  }
  .name { display: flex; flex-direction: column; min-width: 0; }
  .eyebrow { font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--muted); font-weight: 600; }
  /* Shrinks on narrow phones so it never runs under the status pill. */
  h1 { font-size: 26px; line-height: 1; white-space: nowrap; }
  @media (max-width: 380px) { h1 { font-size: 22px; } }
</style>
