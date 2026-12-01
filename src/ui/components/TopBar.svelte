<script lang="ts">
  import StatusPill from './StatusPill.svelte';
</script>

<header class="top">
  <div class="name">
    <span class="eyebrow">Pico, Azores</span>
    <h1>Pico Fishing Forecast</h1>
  </div>
  <a class="about" href="#/about" aria-label="About and settings">
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.5" /></svg>
  </a>
  <StatusPill />
</header>

<style>
  .top {
    display: flex; align-items: center; gap: 8px;
    padding: max(14px, env(safe-area-inset-top, 0px)) max(16px, env(safe-area-inset-right, 0px)) 10px max(16px, env(safe-area-inset-left, 0px));
    background: var(--surface);
  }
  .about {
    flex: none; width: 44px; height: 44px; margin-left: auto; display: flex; align-items: center; justify-content: center;
    color: var(--muted); border-radius: 8px;
  }
  .about svg { width: 24px; height: 24px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
  .name { display: flex; flex-direction: column; min-width: 0; }
  .eyebrow { font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--muted); font-weight: 600; }
  /* Shrinks on narrow phones so it never runs under the status pill. */
  h1 { font-size: 26px; line-height: 1; white-space: nowrap; }
  @media (max-width: 380px) { h1 { font-size: 22px; } }
</style>
