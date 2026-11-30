<!-- What went into a fish's score: the five parts with how solid the evidence for each is, then legacy factorsHtml's
     footnote. Without a forecast only the footnote shows. -->
<script lang="ts">
  import { factorRows, signed, type Score, type Unscored } from '../../engine/species';
  import type { Species } from '../../engine/types';
  import { breakdownNote } from '../spot';

  let { id, r, month, sp }: { id: string; r: Score | Unscored; month: number; sp: Species } = $props();

  const rows = $derived(factorRows(r, month, sp));
  const note = $derived(breakdownNote(r, month));
</script>

<div class="breakdown" {id}>
  {#if rows.length}
    <ul class="factors" aria-label="What went into the score">
      {#each rows as row (row.key)}
        <li>
          <span>{row.label} <span class="ev">({row.evidence})</span></span>
          {#if row.key === 'cond'}
            <!-- Points either side of zero, from the middle of the track. -->
            <span class="track mid" aria-hidden="true"><i style:left={row.value < 0 ? 50 + Math.max(-50, row.value) + '%' : '50%'}
              style:width={Math.min(50, Math.abs(row.value)) + '%'}></i></span>
            <span class="v">{signed(row.value)}</span>
          {:else}
            <span class="track" aria-hidden="true"><i style:width={row.value + '%'}></i></span>
            <span class="v">{row.value}</span>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
  <p class="fine">{note}</p>
</div>

<style>
  .breakdown { display: flex; flex-direction: column; gap: 6px; padding: 0 12px 12px; }
  .factors { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  li { display: grid; grid-template-columns: minmax(0, 140px) minmax(0, 1fr) 36px; gap: 10px; align-items: center; font-size: 13px; }
  .ev { color: var(--muted); font-size: 11.5px; }
  .track { position: relative; display: block; height: 6px; border-radius: 3px; background: var(--line); overflow: hidden; }
  .track i { position: absolute; top: 0; bottom: 0; left: 0; background: var(--accent); }
  .track.mid::before { content: ''; position: absolute; left: 50%; top: -2px; bottom: -2px; width: 1px; background: var(--muted); }
  .v { font-family: var(--font-data); text-align: right; color: var(--muted); }
  .fine { margin: 0; font-size: 12px; color: var(--muted); }
</style>
