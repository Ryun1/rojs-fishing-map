<script lang="ts">
  import StatusPill from './StatusPill.svelte';
</script>

<!-- The background spans the window; the content sits in the same 880 px column as main. -->
<header class="top">
  <div class="bar">
    <!-- Each half stays whole, so when there isn't room the title wraps to "Pico Fishing" / "Forecast". -->
    <h1><span>Pico Fishing</span> <span>Forecast</span></h1>
    <a class="about" href="#/about" aria-label="About and settings">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.5" /></svg>
    </a>
    <StatusPill />
  </div>
</header>

<style>
  .top {
    padding: max(14px, env(safe-area-inset-top, 0px)) env(safe-area-inset-right, 0px) 10px env(safe-area-inset-left, 0px);
    background: var(--surface);
  }
  /* The title takes the room the icon and the pill leave. It never gets narrower than "Pico Fishing" (min-content), so
     on the narrowest phones with the longest status the pill drops to a line of its own instead of covering it. */
  .bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; max-width: 880px; margin: 0 auto; padding: 0 16px; }
  .bar :global(#status) { margin-left: auto; }
  .about {
    flex: none; width: 44px; height: 44px; display: flex; align-items: center; justify-content: center;
    color: var(--muted); border-radius: 8px;
  }
  .about svg { width: 24px; height: 24px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
  h1 { flex: 1 1 0; min-width: min-content; font-size: 26px; line-height: 1.05; }
  h1 span { white-space: nowrap; }
  /* Narrow phones: smaller (never under 20 px), and on two lines when the pill needs the room. */
  @media (max-width: 380px) { h1 { font-size: 22px; } }
  @media (max-width: 340px) { h1 { font-size: 20px; } }
</style>
