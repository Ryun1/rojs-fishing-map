<!-- The island map: a marker per spot showing its fishability over the window (the same shapes as legacy), the wind and
     sea dials, the phone's position, a legend and the OpenStreetMap credit. Markers are buttons, one tab stop with
     arrow keys between them (legacy rove), and open the spot. -->
<script lang="ts">
  import type { Cond } from '../../engine/conditions';
  import type { RankedSpot } from '../../engine/forecast';
  import { LEVELS } from '../../engine/rating';
  import { SPOTS } from '../../engine/data';
  import { mapXY } from '../../engine/geo';
  import { roving } from '../a11y';
  import { dials, markerLabel } from '../home';
  import { FAIAL, PICO, SAO_JORGE, SEA, VIEWBOX } from '../map-paths';

  let { conds, ranked, selected, gps, onpick, onlocate }: {
    /** Every spot at the chosen moment, in SPOTS order (for the dials). */
    conds: Cond[];
    /** Every spot over the window (for the markers). */
    ranked: RankedSpot[];
    /** The chosen spot's id: ringed, and the markers' tab stop. */
    selected: string;
    gps: { lat: number; lon: number } | null;
    onpick: (id: string) => void;
    /** With this, the legend row has a "Use my location" button. */
    onlocate?: () => void;
  } = $props();

  type Key = 0 | 1 | 2 | 3 | 'x';
  const KEYS: Key[] = [0, 1, 2, 3, 'x'];

  /* Markers are drawn at 80% size so neighbouring spots stay apart; label.at moves a marker off a crowded stretch of
     coast, with a thin lead line back to the real position (legacy drawMap). */
  const marks = $derived(SPOTS.map((s, i) => {
    const r = ranked.find(x => x.i === i), level = r ? r.level : null;
    const [px, py] = mapXY(s.lat, s.lon), at = s.label.at ?? [0, 0];
    return { s, px, py, x: px + at[0], y: py + at[1], moved: !!(at[0] || at[1]), level, key: (level === null ? 'x' : level) as Key };
  }));
  const anyX = $derived(marks.some(m => m.level === null));
  const d = $derived(dials(conds));
  const me = $derived(gps ? mapXY(gps.lat, gps.lon) : null);

  /* The arrow points the way the wind or sea is heading, from its centre; `from` is the compass direction it comes from. */
  function arrow(from: number): string {
    const a = (from + 180) * Math.PI / 180, dx = Math.sin(a) * 9, dy = -Math.cos(a) * 9;
    const f = (n: number): string => n.toFixed(1);
    const b1 = a + 2.6, b2 = a - 2.6;
    return `M${f(-dx)} ${f(-dy)} L${f(dx)} ${f(dy)} M${f(dx + Math.sin(b1) * 6)} ${f(dy - Math.cos(b1) * 6)} L${f(dx)} ${f(dy)} ` +
      `L${f(dx + Math.sin(b2) * 6)} ${f(dy - Math.cos(b2) * 6)}`;
  }

  function onkeydown(e: KeyboardEvent, id: string): void {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onpick(id); }
  }
</script>

{#snippet shape(k: Key)}
  {#if k === 0}<circle class="s0" r="9" />
  {:else if k === 1}<path class="s1" d="M0 -11 L10 7 L-10 7 Z" />
  {:else if k === 2}<rect class="s2" x="-8" y="-8" width="16" height="16" />
  {:else if k === 3}<circle class="s3bg" r="10" /><path class="s3" d="M-5 -5 L5 5 M5 -5 L-5 5" />
  {:else}<circle class="sn" r="8" />{/if}
{/snippet}

<div class="mapbox" use:roving={{ items: '.mk', cols: 0 }}>
  <svg class="map" viewBox={VIEWBOX} role="group" aria-label="Map of Pico with the fishing spots">
    <rect class="sea" x={SEA.x} y={SEA.y} width={SEA.width} height={SEA.height} />
    <path class="other" d={FAIAL} />
    <path class="other" d={SAO_JORGE} />
    <path class="pico" d={PICO} />
    <text class="iname small" x="76" y="120" aria-hidden="true">← Faial</text>
    <text class="iname small" x="546" y="126" text-anchor="end" aria-hidden="true">São Jorge ↑</text>
    <text class="iname" x="305" y="228" text-anchor="middle" aria-hidden="true">PICO</text>
    {#if d.wind}
      <g class="dial" transform="translate(428 166)">
        <circle class="disc" r="17" /><path class="arrow" d={arrow(d.wind.from)} />
        <text class="alab" y="33">{d.wind.label}</text>
      </g>
    {/if}
    {#if d.sea}
      <g class="dial" transform="translate(500 166)">
        <circle class="disc" r="17" /><path class="arrow swell" d={arrow(d.sea.from)} />
        <text class="alab" y="33">{d.sea.label}</text>
      </g>
    {/if}
    {#each marks as m (m.s.id)}
      {#if m.moved}<path class="lead" d="M{m.px.toFixed(1)} {m.py.toFixed(1)} L{m.x.toFixed(1)} {m.y.toFixed(1)}" />{/if}
    {/each}
    {#if me}<circle class="me" cx={me[0].toFixed(1)} cy={me[1].toFixed(1)} r="7"><title>You</title></circle>{/if}
    {#each marks as m (m.s.id)}
      <g class="mk" class:sel={m.s.id === selected} data-spot={m.s.id} data-level={m.key} role="button"
        aria-current={m.s.id === selected ? 'true' : undefined} tabindex={m.s.id === selected ? 0 : -1} aria-label={markerLabel(m.s.name, m.level)}
        transform="translate({m.x.toFixed(1)} {m.y.toFixed(1)}) scale(0.8)"
        onclick={() => onpick(m.s.id)} onkeydown={e => onkeydown(e, m.s.id)}>
        <circle class="hit" r="22" />
        <circle class="ring" r="15" />
        <circle class="focus" r="20" />
        {#each KEYS as k (k)}
          <g class="shape s{k}" class:on={k === m.key}>{@render shape(k)}</g>
        {/each}
        <text class="lbl" x={m.s.label.dx} y={m.s.label.dy} text-anchor={m.s.label.anchor} aria-hidden="true">{m.s.short || m.s.name}</text>
      </g>
    {/each}
  </svg>
  <div class="legend">
    {#each [0, 1, 2, 3, ...(anyX ? ['x' as const] : [])] as k (k)}
      <span><svg viewBox="-12 -12 24 24" aria-hidden="true">{@render shape(k as Key)}</svg>{k === 'x' ? 'No forecast' : LEVELS[k as number]}</span>
    {/each}
    <span><svg viewBox="-12 -12 24 24" aria-hidden="true"><path class="key-arrow" d="M-8 8 L7 -7 M-1 -7 L7 -7 L7 1" /></svg>Wind and sea heading</span>
    {#if onlocate}<button class="pill gps" type="button" onclick={onlocate}>Use my location</button>{/if}
    <span class="credit">© OpenStreetMap contributors</span>
  </div>
</div>

<style>
  .mapbox { background: var(--surface); border: 1px solid var(--line); border-radius: 10px; overflow: hidden; }
  .map { display: block; width: 100%; height: auto; }
  .sea { fill: color-mix(in srgb, var(--accent) 16%, var(--surface)); }
  .pico { fill: var(--surface); stroke: var(--muted); stroke-width: 1.2; }
  .other { fill: color-mix(in srgb, var(--line) 55%, var(--bg)); stroke: var(--line); stroke-width: 1; }
  .iname { fill: var(--muted); font-family: var(--font-display); font-size: 20px; letter-spacing: 0.2em; }
  .iname.small { font-size: 15px; letter-spacing: 0.08em; font-style: italic; }
  .mk { cursor: pointer; }
  .mk:focus { outline: none; }
  .hit { fill: transparent; pointer-events: all; }
  .ring, .focus { fill: none; stroke: none; }
  .mk.sel .ring { stroke: var(--accent); stroke-width: 3; }
  .mk:focus-visible .focus { stroke: var(--fg); stroke-width: 2; stroke-dasharray: 4 3; }
  .lbl {
    font-family: var(--font-body); font-size: 19px; font-weight: 600; fill: var(--fg);
    paint-order: stroke; stroke: var(--surface); stroke-width: 4px; stroke-linejoin: round;
  }
  .mk.sel .lbl { fill: var(--accent); }
  .shape { opacity: 0; }
  .shape.on { opacity: 1; }
  @media (prefers-reduced-motion: no-preference) {
    .shape { transition: opacity 0.2s ease; }
  }
  .s0 { fill: var(--good); }
  .s1 { fill: var(--warn); }
  .s2 { fill: var(--bad); }
  .s3 { stroke: var(--bad); stroke-width: 4.5; stroke-linecap: round; fill: none; }
  .s3bg { fill: var(--surface); stroke: var(--bad); stroke-width: 1.5; }
  .sn { fill: var(--surface); stroke: var(--muted); stroke-width: 2; }
  .disc { fill: var(--surface); stroke: var(--line); stroke-width: 1.2; }
  .arrow { stroke: var(--fg); stroke-width: 3; fill: none; stroke-linecap: round; stroke-linejoin: round; }
  .arrow.swell { stroke: var(--accent); }
  .lead { stroke: var(--muted); stroke-width: 1.2; fill: none; }
  .alab { font-family: var(--font-data); font-size: 12px; fill: var(--fg); text-anchor: middle; }
  .me { fill: var(--accent); stroke: var(--surface); stroke-width: 2.5; }
  .legend {
    display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; padding: 8px 12px;
    border-top: 1px solid var(--line); font-size: 12.5px; color: var(--muted);
  }
  .legend span { display: inline-flex; align-items: center; gap: 5px; }
  .legend svg { width: 12px; height: 12px; }
  .key-arrow { stroke: currentColor; stroke-width: 2.6; fill: none; stroke-linecap: round; stroke-linejoin: round; }
  .legend .credit { margin-left: auto; font-size: 11px; }
  /* 36 px drawn, 44 px to touch (.pill::after); the legend's 8 px padding leaves room for the extra 4 px each side. */
  .legend .gps { color: var(--fg); }
</style>
