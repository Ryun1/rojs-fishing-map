<!-- A fish picture: the catch photo, or for a fish with no photo the legacy drawing. Decorative: the fish is named in the text beside it. -->
<script lang="ts">
  import { fishPhoto } from '../fish';
  import { FISH_SVG } from '../fish-drawings';

  let { id, width = 56, height = 28 }: { id: string; width?: number; height?: number } = $props();
  const src = $derived(fishPhoto(id));
</script>

{#if src}
  <img class="pic" {src} alt="" {width} {height} loading="lazy" decoding="async" />
{:else if FISH_SVG[id]}
  <svg class="pic" viewBox="0 0 120 48" {width} {height} aria-hidden="true" focusable="false">
    <!-- Trusted constant from fish-drawings.ts (the legacy FISH table), never user input. -->
    <g class="ink">{@html FISH_SVG[id]}</g>
  </svg>
{/if}

<style>
  .pic { flex: none; object-fit: cover; border-radius: 4px; background: color-mix(in srgb, var(--line) 40%, var(--surface)); }
  /* The legacy drawing's thin outline. */
  .ink { stroke: #13222B; stroke-opacity: 0.35; stroke-width: 0.5; }
</style>
