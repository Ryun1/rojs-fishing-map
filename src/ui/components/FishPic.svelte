<!-- A fish picture: the catch photo, or for the moray (no photo) the legacy drawing. Decorative: the fish is named in the text beside it. -->
<script lang="ts">
  import { fishPhoto } from '../fish';

  let { id, width = 56, height = 28 }: { id: string; width?: number; height?: number } = $props();
  const src = $derived(fishPhoto(id));
</script>

{#if src}
  <img class="pic" {src} alt="" {width} {height} loading="lazy" decoding="async" />
{:else if id === 'moray'}
  <svg class="pic" viewBox="0 0 120 48" {width} {height} aria-hidden="true" focusable="false">
    <g class="ink">
      <path d="M6 25 C14 19 22 19 30 25 C40 33 50 31 58 24 C68 16 78 18 86 25 C94 31 104 30 112 22 L114 26 C106 36 92 38 84 31 C77 25 69 24 62 30 C52 38 38 40 28 31 C21 26 14 27 8 31 Z" fill="#A58A3F" />
      <path d="M30 25 C40 33 50 31 58 24 C68 16 78 18 86 25 C94 31 104 30 112 22" stroke="#6F5A1E" stroke-width="2" fill="none" />
      <circle cx="26" cy="28" r="1.5" fill="#4B3A12" /><circle cx="40" cy="31" r="1.5" fill="#4B3A12" /><circle cx="54" cy="29" r="1.5" fill="#4B3A12" />
      <circle cx="70" cy="22" r="1.5" fill="#4B3A12" /><circle cx="84" cy="27" r="1.5" fill="#4B3A12" /><circle cx="98" cy="29" r="1.5" fill="#4B3A12" />
      <path d="M4 27 L14 28.5" stroke="#2D2208" stroke-width="1" fill="none" />
      <path d="M5 28.4 L12 30 L9 28.4 Z" fill="#E9E2CC" />
      <circle cx="13" cy="25" r="1.4" fill="#fff" /><circle cx="13.3" cy="25" r=".8" fill="#13222B" />
    </g>
  </svg>
{/if}

<style>
  .pic { flex: none; object-fit: cover; border-radius: 4px; background: color-mix(in srgb, var(--line) 40%, var(--surface)); }
  /* The legacy drawing's thin outline. */
  .ink { stroke: #13222B; stroke-opacity: 0.35; stroke-width: 0.5; }
</style>
