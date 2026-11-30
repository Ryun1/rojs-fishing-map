<!-- One fish's season (legacy renderSeasons for a single fish): the month chips, the reading for the chosen month, and the
     12-month sparkline. The chips are one tab stop and the arrow keys (wrapping), Home and End pick a month; the bars are
     one tab stop whose arrow keys move focus only, as legacy, and a press picks that month. -->
<script lang="ts">
  import { tick } from 'svelte';
  import { MONTHS } from '../../engine/time';
  import type { Species } from '../../engine/types';
  import { roving } from '../a11y';
  import { seasonOf } from '../fishview';

  let { sp, month, onpick }: { sp: Species; month: number; onpick: (m: number) => void } = $props();

  const i = $derived(month - 1);
  const cur = $derived(seasonOf(sp, month));
  let chips: HTMLElement | undefined = $state();
  let bars: HTMLElement | undefined = $state();

  /* The bars' tab stop is owned here and by the roving action only: it goes back to the chosen month whenever that changes. */
  $effect(() => {
    const k = i;
    bars?.querySelectorAll<HTMLElement>('button').forEach((b, j) => { b.tabIndex = j === k ? 0 : -1; });
  });

  async function onkeydown(e: KeyboardEvent): Promise<void> {
    const to = ({ ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: 11 } as Record<string, number>)[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const k = (to + 12) % 12;
    onpick(k + 1);
    await tick();
    chips?.querySelectorAll<HTMLElement>('button')[k]?.focus();
  }
</script>

<div class="season">
  <div class="months" role="group" aria-label="Month" bind:this={chips}>
    {#each MONTHS as n, k (n)}
      <button type="button" aria-pressed={k === i} aria-label={n} tabindex={k === i ? 0 : -1} onclick={() => onpick(k + 1)} {onkeydown}>{n.slice(0, 3)}</button>
    {/each}
  </div>
  <p class="reading {cur.cls}"><span class="mo">{MONTHS[i]}</span><span class="num">{cur.value}</span><span class="word">{cur.word}</span></p>
  <div class="spark" role="group" aria-label="{sp.name} by month; arrow keys to move" bind:this={bars} use:roving={{ items: 'button', cols: 0 }}>
    {#each sp.season as v, k (k)}
      <button type="button" class:on={k === i} aria-pressed={k === i}
        aria-label="{sp.name}, {MONTHS[k]}: {Math.round(v * 100)}" onclick={() => onpick(k + 1)}>
        <span style:height={Math.max(4, Math.round(v * 100)) + '%'}></span>
      </button>
    {/each}
  </div>
  <div class="axis" aria-hidden="true">
    {#each MONTHS as n, k (n)}<span class:on={k === i}>{n[0]}</span>{/each}
  </div>
</div>

<style>
  .season { display: flex; flex-direction: column; gap: 10px; }
  .months { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 6px; }
  .months button {
    min-height: 44px; min-width: 0; padding: 0; border-radius: 8px; border: 1px solid var(--line); background: var(--surface);
    font: 500 13px var(--font-data); cursor: pointer;
  }
  .months button[aria-pressed='true'] { background: var(--accent); border-color: var(--accent); color: var(--accent-ink); }
  .reading { margin: 0; display: flex; align-items: baseline; gap: 10px; }
  .mo { font: 700 20px var(--font-display); }
  .num { font: 500 24px var(--font-data); }
  .word { font-weight: 600; font-size: 14px; color: var(--muted); }
  .reading.lk2 .word, .reading.lk1 .word { color: var(--accent); }
  .spark { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 3px; height: 64px; }
  .spark button {
    display: flex; align-items: flex-end; height: 100%; min-width: 0; padding: 0; border: 0; border-radius: 3px;
    background: transparent; cursor: pointer;
  }
  .spark button span {
    display: block; width: 100%; border-radius: 2px 2px 0 0;
    background: color-mix(in srgb, var(--accent) 30%, var(--surface));
  }
  .spark button.on span { background: var(--accent); }
  .spark button:hover span { background: color-mix(in srgb, var(--accent) 60%, var(--surface)); }
  .spark button:focus-visible { outline-offset: 1px; }
  .axis {
    display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 3px; margin-top: -6px;
    font: 500 11px var(--font-data); color: var(--muted); text-align: center;
  }
  .axis .on { color: var(--accent); }
</style>
