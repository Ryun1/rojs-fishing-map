<!-- The shape for a fishability level (circle Good, triangle Fair, square Poor, cross Unsafe, ring No forecast), so the
     level is never carried by colour alone. Same shapes as the map. -->
<script lang="ts">
  let { level }: { level: number | null } = $props();
</script>

<svg viewBox="-12 -12 24 24" aria-hidden="true">
  {#if level === 0}<circle class="s0" r="9" />
  {:else if level === 1}<path class="s1" d="M0 -11 L10 7 L-10 7 Z" />
  {:else if level === 2}<rect class="s2" x="-8" y="-8" width="16" height="16" />
  {:else if level === 3}<circle class="s3bg" r="10" /><path class="s3" d="M-5 -5 L5 5 M5 -5 L-5 5" />
  {:else}<circle class="sn" r="8" />{/if}
</svg>

<style>
  svg { width: 12px; height: 12px; flex: none; }
  .s0 { fill: var(--good); }
  .s1 { fill: var(--warn); }
  .s2 { fill: var(--bad); }
  .s3 { stroke: var(--bad); stroke-width: 4.5; stroke-linecap: round; fill: none; }
  .s3bg { fill: var(--surface); stroke: var(--bad); stroke-width: 1.5; }
  .sn { fill: var(--surface); stroke: var(--muted); stroke-width: 2; }
</style>
