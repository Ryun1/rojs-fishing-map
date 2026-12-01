<!-- The week: spots down, days across (legacy renderWeek, so it stays readable on a phone however many spots there are),
     each box split into morning, afternoon and evening, top to bottom, and rated by its worst hour. Arrow keys move over the grid (one tab stop); a tap picks that day, spot and part of the day. -->
<script lang="ts">
  import { SPOTS } from '../../engine/data';
  import { SLOTS, type WeekDay } from '../../engine/forecast';
  import { LEVELS } from '../../engine/rating';
  import { DAYS } from '../../engine/time';
  import { roving } from '../a11y';
  import LevelIcon from './LevelIcon.svelte';

  let { days, date, spot, onpick }: { days: WeekDay[]; date: string; spot: string; onpick: (day: WeekDay, si: number) => void } = $props();

  const wd = (d: WeekDay): string => DAYS[new Date(Date.UTC(d.y, d.m - 1, d.d)).getUTCDay()];
  const key = (d: WeekDay, si: number): string => d.date + '|' + SPOTS[si].id;
  const said = (d: WeekDay, si: number): string =>
    wd(d) + ' ' + d.d + ', ' + SPOTS[si].name + ': ' + SLOTS.map((sl, n) => sl[2] + ' ' + (d.row[si][n] === null ? 'no forecast' : LEVELS[d.row[si][n] as number])).join(', ');

  /* The one tab stop: the picked box, or the first box when the pick is not in the week. The roving action moves focus
     and the stop between presses; this only resets it when the pick or the days change. */
  const stop = $derived(days.some(d => d.date === date) ? date + '|' + spot : days[0] ? key(days[0], 0) : '');
  let table: HTMLElement | undefined = $state();
  function resetStop(): void {
    const at = stop;
    table?.querySelectorAll<HTMLButtonElement>('button.wk').forEach(b => { b.tabIndex = b.dataset.week === at ? 0 : -1; });
  }
  $effect(() => { void stop; void days; resetStop(); });
</script>

<table bind:this={table} class="week" use:roving={{ items: 'button.wk', cols: days.length }}>
  <thead>
    <tr>
      <td class="corner"></td>
      {#each days as d (d.date)}
        <th scope="col" class:today={d.k === 0} class:conf1={d.conf === 1} class:conf2={d.conf === 2}>{#if d.k === 0}Today{:else}{wd(d)}<br />{d.d}{/if}{#if d.conf}<span class="sr-only">{d.conf === 1 ? ', less certain' : ', rough guide'}</span>{/if}</th>
      {/each}
    </tr>
  </thead>
  <tbody>
    {#each SPOTS as s, si (s.id)}
      <tr>
        <th scope="row" class:sel={s.id === spot}>{s.short || s.name}</th>
        {#each days as d (d.date)}
          <td class:conf1={d.conf === 1} class:conf2={d.conf === 2}>
            <button type="button" class="wk" class:sel={d.date === date && s.id === spot} data-week={key(d, si)}
              aria-label={said(d, si) + (d.conf === 1 ? ' (less certain)' : d.conf === 2 ? ' (rough guide)' : '')} onclick={() => onpick(d, si)}>
              {#each d.row[si] as v, n (n)}
                <span class="seg {v === null ? 'lx' : 'l' + v}"><LevelIcon level={v} /></span>
              {/each}
            </button>
          </td>
        {/each}
      </tr>
    {/each}
  </tbody>
</table>

<style>
  .week { width: 100%; min-width: 0; table-layout: fixed; border-collapse: separate; border-spacing: 3px; font-size: 12.5px; }
  th, td { padding: 0; border: 0; text-align: center; }
  thead th { font-family: var(--font-data); font-weight: 500; font-size: 11.5px; color: var(--muted); line-height: 1.15; padding-bottom: 4px; vertical-align: bottom; }
  thead th.today { color: var(--accent); }
  .corner { width: 5.2rem; }
  tbody th { text-align: left; font-weight: 600; font-size: 12px; line-height: 1.15; overflow-wrap: anywhere; padding-right: 2px; }
  tbody th.sel { color: var(--accent); }
  /* The boxes are narrow with seven days across, so the three parts of the day stack. */
  .wk { width: 100%; display: flex; flex-direction: column; gap: 1px; padding: 2px; border: 1px solid transparent; border-radius: 6px; background: none; min-height: 44px; cursor: pointer; }
  .wk.sel { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
  .seg :global(svg) { width: 10px; height: 10px; }
  .seg { flex: 1; display: flex; align-items: center; justify-content: center; border-radius: 3px; min-width: 0; }
  .l0 { background: color-mix(in srgb, var(--good) 24%, var(--surface)); }
  .l1 { background: color-mix(in srgb, var(--warn) 24%, var(--surface)); }
  .l2 { background: color-mix(in srgb, var(--bad) 18%, var(--surface)); }
  .l3 { background: color-mix(in srgb, var(--bad) 34%, var(--surface)); }
  .lx { background: color-mix(in srgb, var(--line) 50%, var(--surface)); }
  /* Further out the forecast is less certain: fade the level colours, never below readable. */
  td.conf1 .seg { opacity: 0.8; }
  td.conf2 .seg { opacity: 0.6; }
  thead th.conf1 { opacity: 0.85; }
  thead th.conf2 { opacity: 0.7; font-style: italic; }
</style>
