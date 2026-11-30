<!-- Twelve month chips (Jan to Dec): one tab stop, and the arrow keys (wrapping), Home and End pick a month. -->
<script lang="ts">
  import { tick } from 'svelte';
  import { MONTHS } from '../../engine/time';

  let { month, onpick, label = 'Month' }: { month: number; onpick: (m: number) => void; label?: string } = $props();

  const i = $derived(month - 1);
  let chips: HTMLElement | undefined = $state();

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

<div class="months" role="group" aria-label={label} bind:this={chips}>
  {#each MONTHS as n, k (n)}
    <button type="button" aria-pressed={k === i} aria-label={n} tabindex={k === i ? 0 : -1} onclick={() => onpick(k + 1)} {onkeydown}>{n.slice(0, 3)}</button>
  {/each}
</div>

<style>
  .months { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 6px; }
  .months button {
    min-height: 44px; min-width: 0; padding: 0; border-radius: 8px; border: 1px solid var(--line); background: var(--surface);
    color: var(--fg); font: 500 13px var(--font-data); cursor: pointer;
  }
  .months button[aria-pressed='true'] { background: var(--accent); border-color: var(--accent); color: var(--accent-ink); }
</style>
