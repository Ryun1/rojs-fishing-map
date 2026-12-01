<!-- The spot's conditions as a two-column grid of tiles: label, value, and the rest of the legacy line. -->
<script lang="ts">
  import type { Tile } from '../spot';

  let { tiles }: { tiles: Tile[] } = $props();
</script>

<ul class="tiles">
  {#each tiles as t (t.k)}
    <li class="tile">
      <span class="k">{t.k}</span>
      <span class="v">{#if t.v === '—'}<span aria-hidden="true">—</span>{:else}{t.v}{/if}</span>
      {#if t.s}<span class="s">{t.s}</span>{/if}
    </li>
  {/each}
</ul>

<style>
  .tiles { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .tile {
    display: flex; flex-direction: column; gap: 2px; min-width: 0; padding: 10px 12px;
    border-radius: 8px; border: 1px solid var(--line); background: var(--surface);
  }
  .k { font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--muted); font-weight: 600; }
  .v { font-family: var(--font-data); font-size: 17px; font-weight: 500; line-height: 1.2; overflow-wrap: anywhere; }
  .s { font-size: 12.5px; color: var(--muted); overflow-wrap: anywhere; }
</style>
