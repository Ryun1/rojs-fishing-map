<script lang="ts">
  import { app, refresh } from '../store.svelte';

  const none = $derived(app.source === 'live' && !app.live && !app.loading);
  /* The name starts with the visible text (WCAG 2.5.3), then the full status and what pressing does. */
  const label = $derived(statusLabel(app.statusShort, app.status.text, app.loading));

  /* Parts joined with '. ', a trailing ellipsis dropped, the full text left out when it repeats the short one.
     "Loading…" alone becomes just "Loading the forecast", which still starts with the visible word. */
  function statusLabel(short: string, full: string, loading: boolean): string {
    const s = short.replace(/…$/, '');
    if (loading) return s === 'Loading' ? 'Loading the forecast' : s + '. Loading the forecast';
    return [s, full === short ? '' : full.replace(/…$/, ''), 'Refresh the forecast'].filter(Boolean).join('. ');
  }

  /* Stays enabled while loading (aria-disabled), so a focused pill keeps focus through the refresh. */
  function press(): void {
    if (!app.loading) void refresh(true);
  }
</script>

<!-- The pill shows a short form; the full status is in its accessible name and tooltip. -->
<button id="status" type="button" class="pill" class:stale={app.status.stale} class:none aria-disabled={app.loading}
  aria-busy={app.loading} aria-label={label} title={app.status.text} onclick={press}>
  <svg class:spin={app.loading} viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7" /><path d="M21 4v5h-5" /></svg>
  <span class="st">{app.statusShort}</span>
</button>

<style>
  .pill {
    white-space: nowrap; display: flex; align-items: center; gap: 6px; flex-shrink: 0; min-height: 44px; padding: 0 12px; border-radius: 999px;
    border: 1px solid var(--line); background: var(--bg); color: var(--muted); font: 500 12.5px var(--font-body); cursor: pointer;
  }
  .pill.stale, .pill.none { color: var(--bad); }
  .pill[aria-disabled='true'] { cursor: progress; }
  svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  @media (prefers-reduced-motion: no-preference) {
    .spin { animation: spin 1s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
  }
</style>
