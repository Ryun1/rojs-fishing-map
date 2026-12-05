<!-- One ranked spot (legacy renderRanked row): rank, name, badge, the best fish over the window with its picture, and the
     worst reason, and with the phone's position the distance to it (legacy renderSpots). The whole card is a link to the
     spot. A spot rated Poor or Unsafe over the window gets a compact card (compactCard): no fish line or picture, only
     the reason. -->
<script lang="ts">
  import type { RankedSpot } from '../../engine/forecast';
  import { km } from '../../engine/geo';
  import { cardLine, partial, worstText } from '../home';
  import Badge from './Badge.svelte';
  import FishPic from './FishPic.svelte';

  let { r, rank, selected = false, gps = null, onopen }: {
    r: RankedSpot; rank: number; selected?: boolean; gps?: { lat: number; lon: number } | null; onopen: (id: string) => void;
  } = $props();

  const dist = $derived(gps ? ' · ' + km(gps, r.spot).toFixed(1) + ' km' : '');
  const line = $derived(cardLine(r));
  const why = $derived(worstText(r));

  function onclick(e: MouseEvent): void {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onopen(r.spot.id);
  }
</script>

<a class="card" class:sel={selected} href="#/spot/{r.spot.id}" data-spot={r.spot.id}
  aria-current={selected ? 'true' : undefined} {onclick}>
  <span class="rk">{rank}</span>
  <span class="top"><span class="nm">{r.spot.name}{#if dist}<span class="dist">{dist}</span>{/if}</span> <Badge level={r.level} /></span>
  <svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
  {#if line}
    <span class="line">{#if r.sp}<FishPic id={r.sp.id} width={40} height={20} />{/if}<span>{line}</span></span>
  {/if}
  {#if why}<span class="why">{why}</span>{/if}
  {#if partial(r)}<span class="why">The forecast covers only part of this window.</span>{/if}
</a>

<style>
  .card {
    display: grid; grid-template-columns: 2ch minmax(0, 1fr) auto; gap: 2px 10px; align-items: center;
    min-height: 44px; padding: 8px 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface);
    color: var(--fg); text-decoration: none;
  }
  .card.sel { border-color: var(--accent); }
  .card:hover { border-color: var(--accent); }
  /* Two digits wide in the data font, so every card lines up with 10 or more spots. */
  .rk { font-family: var(--font-data); font-size: 14px; color: var(--muted); text-align: right; }
  .top { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; min-width: 0; }
  .nm { font-weight: 600; font-size: 16px; line-height: 1.35; }
  .dist { font-weight: 400; font-size: 14px; color: var(--muted); }
  .chev { width: 16px; height: 16px; fill: none; stroke: var(--muted); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .line, .why { grid-column: 2 / 4; }
  .line { display: flex; align-items: center; gap: 8px; min-width: 0; font-size: 14px; line-height: 1.4; }
  /* The reason is safety information: it wraps in full, never clamped. */
  .why { font-size: 13px; line-height: 1.35; color: var(--muted); }
</style>
