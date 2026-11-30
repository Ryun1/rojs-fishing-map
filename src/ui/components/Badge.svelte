<!-- A fishability badge: Good, Fair, Poor, Unsafe, or "No forecast". Colour is never the only cue: the word is always there. -->
<script lang="ts">
  import { LEVELS } from '../../engine/rating';

  let { level }: { level: number | null } = $props();
</script>

<span class="badge {level === null ? 'lx' : 'l' + level}">{level === null ? 'No forecast' : LEVELS[level]}</span>

<style>
  .badge {
    display: inline-block; padding: 1px 9px; border-radius: 999px; border: 1px solid currentColor;
    font: 600 12.5px/1.45 var(--font-body); white-space: nowrap;
  }
  .l0 { color: var(--good); }
  .l1 { color: var(--warn); }
  .l2 { color: var(--bad); }
  .l3 { color: var(--surface); background: var(--bad); border-color: var(--bad); }
  .lx { color: var(--muted); }
  @media (prefers-reduced-motion: no-preference) {
    .badge { transition: color 0.2s ease, background-color 0.2s ease, border-color 0.2s ease; }
  }
</style>
