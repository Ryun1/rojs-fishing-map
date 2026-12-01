<script lang="ts">
  import type { Snippet } from 'svelte';
  import { go, route, tabOf, type TabId } from '../router.svelte';

  type Tab = { id: TabId; label: string; path: string; icon: Snippet };
  const tabs: Tab[] = [
    { id: 'home', label: 'Forecast', path: '/', icon: forecastIcon },
    { id: 'fish', label: 'Fish', path: '/fish', icon: fishIcon },
    { id: 'week', label: 'Week', path: '/week', icon: weekIcon },
    { id: 'about', label: 'About', path: '/about', icon: aboutIcon },
  ];
  const active = $derived(tabOf(route));
  let list: HTMLElement;

  /* Roving tabindex: the selected tab is the only tab stop. */
  $effect(() => {
    const a = active;
    list.querySelectorAll<HTMLElement>('[role=tab]').forEach(b => { b.tabIndex = b.id === 'tab-' + a ? 0 : -1; });
  });

  function open(t: Tab): void {
    if (t.id === active && route.name === t.id && !route.id) return;
    go(t.path);
    window.scrollTo(0, 0);
  }

  /* Automatic activation, as legacy: arrows (wrapping), Home and End move focus and open that tab. */
  function onkeydown(e: KeyboardEvent): void {
    const i = tabs.findIndex(t => t.id === active);
    const j = ({ ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: tabs.length - 1 } as Record<string, number>)[e.key];
    if (j === undefined) return;
    e.preventDefault();
    const t = tabs[(j + tabs.length) % tabs.length];
    open(t);
    document.getElementById('tab-' + t.id)?.focus();
  }
</script>

{#snippet forecastIcon()}<path d="M2 15c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2" /><path d="M2 19c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2" /><path d="M12 3v7M9 7l3 3 3-3" />{/snippet}
{#snippet fishIcon()}<path d="M3 12c3-5 9-6 13-3l5-3v12l-5-3c-4 3-10 2-13-3z" /><circle cx="8" cy="11" r="0.8" />{/snippet}
{#snippet weekIcon()}<rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" />{/snippet}
{#snippet aboutIcon()}<circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.5" />{/snippet}

<nav class="tabbar" aria-label="Sections">
  <div class="tabs" role="tablist" bind:this={list}>
    {#each tabs as t (t.id)}
      <button type="button" role="tab" id="tab-{t.id}" aria-controls="panel" aria-selected={active === t.id}
        tabindex={active === t.id ? 0 : -1} onclick={() => open(t)} {onkeydown}>
        <svg viewBox="0 0 24 24" aria-hidden="true">{@render t.icon()}</svg>{t.label}
      </button>
    {/each}
  </div>
</nav>

<style>
  .tabbar {
    position: fixed; z-index: 20; left: 0; right: 0; bottom: 0;
    background: var(--surface); border-top: 1px solid var(--line);
    padding-bottom: env(safe-area-inset-bottom, 0px);
  }
  .tabs { max-width: 880px; margin: 0 auto; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); }
  button {
    min-height: 60px; background: none; border: 0; color: var(--muted); cursor: pointer;
    font-size: 12px; font-weight: 600; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
  }
  button:focus-visible { outline-offset: -4px; border-radius: 8px; }
  button[aria-selected='true'] { color: var(--accent); }
  svg { width: 24px; height: 24px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
  button[aria-selected='true'] svg { stroke-width: 2.2; }
</style>
