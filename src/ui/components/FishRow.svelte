<!-- One fish at the spot (legacy renderRank row): picture, name and Portuguese name, the reason when the score is not
     strong, the score with its likelihood word and a bar. The row is a disclosure button for the score's breakdown. -->
<script lang="ts">
  import { labelOf, type Score, type Unscored } from '../../engine/species';
  import type { Species } from '../../engine/types';
  import Breakdown from './Breakdown.svelte';
  import FishPic from './FishPic.svelte';

  let { sp, r, month, open, ontoggle }: { sp: Species; r: Score | Unscored; month: number; open: boolean; ontoggle: () => void } = $props();

  const lk = $derived(labelOf(r.score));
  const panel = $derived('bd-' + sp.id);
</script>

<li class="item {lk[0]}">
  <button type="button" class="fishrow" data-fish={sp.id} aria-expanded={open} aria-controls={open ? panel : undefined} onclick={ontoggle}>
    <FishPic id={sp.id} width={64} height={32} />
    <span class="text">
      <span class="sname">{sp.name} <span class="pt">{sp.pt}</span></span>
      {#if r.score < 70 && r.why}<span class="why">{r.why}</span>{/if}
    </span>
    <span class="score">{r.score}<small>{lk[1]}</small></span>
    <svg class="chev" class:open viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
    <span class="track" aria-hidden="true"><span class="fill" style:width={Math.max(1, r.score) + '%'}></span></span>
  </button>
  {#if open}<Breakdown id={panel} {r} {month} {sp} />{/if}
</li>

<style>
  .item { border-radius: 8px; border: 1px solid var(--line); background: var(--surface); }
  .fishrow {
    width: 100%; min-height: 44px; display: grid; grid-template-columns: 64px minmax(0, 1fr) auto 16px; gap: 4px 12px; align-items: center;
    padding: 10px 12px; border: 0; border-radius: 8px; background: none; color: inherit; text-align: left; cursor: pointer;
  }
  .text { display: flex; flex-direction: column; min-width: 0; }
  .sname { font-weight: 600; }
  .pt { font-weight: 400; color: var(--muted); font-size: 13px; }
  .why { font-size: 12.5px; color: var(--muted); }
  .score { display: flex; flex-direction: column; align-items: flex-end; line-height: 1.1; font-family: var(--font-data); font-size: 20px; }
  .score small { font: 600 11.5px/1.3 var(--font-body); }
  .lk2 .score small, .lk1 .score small { color: var(--accent); }
  .lk0 .score small { color: var(--muted); }
  .chev { width: 16px; height: 16px; fill: none; stroke: var(--muted); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .chev.open { transform: rotate(180deg); }
  .track { grid-column: 1 / -1; display: block; height: 6px; border-radius: 3px; background: var(--line); overflow: hidden; }
  .fill { display: block; height: 100%; border-radius: 3px; }
  .lk2 .fill { background: var(--accent); }
  .lk1 .fill { background: color-mix(in srgb, var(--accent) 50%, var(--muted)); }
  .lk0 .fill { background: color-mix(in srgb, var(--muted) 60%, var(--surface)); }
  @media (prefers-reduced-motion: no-preference) {
    .chev { transition: transform 0.2s ease; }
  }
</style>
