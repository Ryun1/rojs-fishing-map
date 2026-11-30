<!-- Seven day chips: weekday (or Today), date, and a morning/afternoon/evening fishability bar. Arrow keys move
     between them (one tab stop, on the pressed chip); Enter or a tap picks the day. -->
<script lang="ts">
  import { LEVELS } from '../../engine/rating';
  import { roving } from '../a11y';
  import type { DayChip } from '../timebar';

  let { days, selected, onpick }: { days: DayChip[]; selected: string; onpick: (date: string) => void } = $props();

  const PARTS = ['morning', 'afternoon', 'evening'];
  const stop = $derived(days.some(d => d.date === selected) ? selected : days[0]?.date);
  /* One owner of the tab stop: whenever the pressed day changes (or a chip is picked), only its chip is tabbable.
     The roving action moves focus and the stop between picks. */
  let group: HTMLElement | undefined = $state();
  function resetStop(): void {
    group?.querySelectorAll<HTMLButtonElement>('button').forEach(b => { b.tabIndex = b.dataset.date === stop ? 0 : -1; });
  }
  $effect(() => { void stop; void days.length; resetStop(); });
  function pick(date: string): void { onpick(date); resetStop(); }

  const said = (d: DayChip): string => ' ' + d.mon + ', ' + d.parts.map((p, k) => PARTS[k] + ' ' + (p === null ? 'no forecast' : LEVELS[p])).join(', ');
</script>

<div bind:this={group} class="days" role="group" aria-label="Day" use:roving={{ items: 'button', cols: 0 }}>
  {#each days as d (d.date)}
    <button type="button" data-date={d.date} aria-pressed={d.date === selected} onclick={() => pick(d.date)}>
      <span class="wd">{d.name}</span>
      <span class="n">{' '}{d.n}</span>
      <span class="sr-only">{said(d)}</span>
      <span class="bar" aria-hidden="true">
        {#each d.parts as p, k (k)}<i class="seg {p === null ? 'lx' : 'l' + p}"></i>{/each}
      </span>
    </button>
  {/each}
</div>

<style>
  .days { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 2px; }
  button {
    display: flex; flex-direction: column; align-items: center; gap: 3px; min-width: 0; min-height: 58px; padding: 6px 3px;
    border-radius: 8px; border: 1px solid var(--line); background: var(--bg); color: var(--fg); cursor: pointer;
  }
  button[aria-pressed='true'] {
    border-color: var(--accent); background: color-mix(in srgb, var(--accent) 12%, var(--surface));
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  .wd { font-size: 11px; font-weight: 600; line-height: 1.2; color: var(--muted); white-space: nowrap; }
  button[aria-pressed='true'] .wd { color: var(--accent); }
  .n { font-family: var(--font-data); font-size: 14px; font-weight: 500; line-height: 1.2; }
  .bar { display: flex; gap: 2px; width: 100%; }
  .seg { flex: 1; height: 5px; border-radius: 2px; }
  .l0 { background: color-mix(in srgb, var(--good) 75%, var(--surface)); }
  .l1 { background: color-mix(in srgb, var(--warn) 75%, var(--surface)); }
  .l2, .l3 { background: color-mix(in srgb, var(--bad) 75%, var(--surface)); }
  .lx { background: color-mix(in srgb, var(--line) 70%, var(--surface)); }
</style>
