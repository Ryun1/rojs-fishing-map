<!-- The day as a slider: dark hours shaded, the tide as a dashed curve, the chosen window boxed with a handle at its
     start, a line at the current time and a fishability cell for every half hour along the bottom. The value is the
     window start; it moves in half hours by key, tap or drag. -->
<script lang="ts">
  import type { Cell } from '../../engine/forecast';
  import { labelOf } from '../../engine/species';
  import { cellIndex, HALF, keyStep, touchIntent, valueText } from '../timebar';

  let {
    cells, value, onchange, len = 3, spotName = '', tide = [], sun = null, nowMs = null, label = 'Time', bars = null, valuetext, stripLabel, barsLabel,
  }: {
    /** One per half hour of the local day (46, 48 or 50). */
    cells: Cell[];
    /** The window start, UTC ms. */
    value: number;
    onchange: (utc: number) => void;
    /** Window length in hours. */
    len?: number;
    /** The spot the cell levels are for, read out with the value. */
    spotName?: string;
    /** Tide level at each cell start and at the day's end (cells.length + 1 values); empty hides the curve. */
    tide?: (number | null)[];
    /** Sunrise and sunset, UTC ms; null leaves the day unshaded. */
    sun?: { rise: number; set: number } | null;
    /** The current time, UTC ms; the Now line shows when it falls on this day. */
    nowMs?: number | null;
    label?: string;
    /** A fish's score (0-100) for each cell, drawn as bars above the strip (the spot screen); null for a cell with no forecast. */
    bars?: (number | null)[] | null;
    /** The spoken value, replacing the default "Tue 24 Nov 07:30, Fair at Madalena". */
    valuetext?: string;
    /** Summaries of the strip and the bars (legacy role="img" labels); without them both are hidden from screen readers. */
    stripLabel?: string;
    barsLabel?: string;
  } = $props();

  const n = $derived(cells.length);
  const start = $derived(n ? cells[0].utc : 0);
  const span = $derived(n * HALF || 1);
  const frac = (utc: number): number => Math.min(1, Math.max(0, (utc - start) / span));
  const pct = (x: number): string => (x * 100).toFixed(2) + '%';

  const idx = $derived(cellIndex(cells, value));
  const level = $derived(idx >= 0 ? cells[idx].level : null);
  const text = $derived(valuetext ?? valueText(value, level, spotName));
  const left = $derived(frac(value));
  const width = $derived(Math.min(len * 3600000 / span, 1 - left));
  const winEnd = $derived(value + len * 3600000);
  const nowAt = $derived(nowMs !== null && nowMs >= start && nowMs < start + span ? frac(nowMs) : null);

  const night = 'color-mix(in srgb, var(--fg) 12%, transparent)';
  const shade = $derived(sun
    ? `linear-gradient(90deg, ${night} 0 ${pct(frac(sun.rise))}, transparent ${pct(frac(sun.rise))} ${pct(frac(sun.set))}, ${night} ${pct(frac(sun.set))} 100%), var(--bg)`
    : 'var(--bg)');

  /* The curve sits above the cell strip: y from 6 (highest of the day) to 40 (lowest) in a 62-tall box. */
  const points = $derived.by(() => {
    const hs = tide.filter((h): h is number => h !== null);
    if (hs.length < 2 || tide.length !== n + 1) return '';
    const lo = Math.min(...hs), rng = Math.max(...hs) - lo || 1;
    return tide.map((h, k) => (h === null ? null : k + ',' + (40 - (h - lo) / rng * 34).toFixed(1))).filter(Boolean).join(' ');
  });

  function go(k: number): void {
    if (!n) return;
    const utc = cells[Math.min(n - 1, Math.max(0, k))].utc;
    if (utc !== value) onchange(utc);
  }

  function onkeydown(e: KeyboardEvent): void {
    const k = keyStep(e.key, Math.max(0, idx), n);
    if (k === null) return;
    e.preventDefault();
    go(k);
  }

  /* Drag: the pointer is captured so the drag carries on outside the box; the time changes only when the pointer
     crosses into another half hour. touch-action: pan-y leaves vertical page scrolling to the browser. A mouse or pen
     commits at once; a finger waits (touchIntent) so that scrolling the page over the scrubber never moves the time. */
  let dragIdx = -1;
  let touch: { x: number; y: number } | null = null;
  const at = (e: PointerEvent, el: HTMLElement): number => {
    const r = el.getBoundingClientRect();
    return Math.min(n - 1, Math.max(0, Math.floor((e.clientX - r.left) / r.width * n)));
  };
  function grab(e: PointerEvent, el: HTMLElement): void {
    touch = null;
    el.setPointerCapture?.(e.pointerId);
    el.focus({ preventScroll: true });
    dragIdx = at(e, el);
    go(dragIdx);
  }
  function onpointerdown(e: PointerEvent): void {
    if (e.button !== 0 || !n) return;
    if (e.pointerType === 'touch') { touch = { x: e.clientX, y: e.clientY }; return; }
    grab(e, e.currentTarget as HTMLElement);
  }
  function onpointermove(e: PointerEvent): void {
    const el = e.currentTarget as HTMLElement;
    if (touch) {
      const i = touchIntent(e.clientX - touch.x, e.clientY - touch.y, false);
      if (i === 'commit') grab(e, el); else if (i === 'drop') touch = null;
      return;
    }
    if (dragIdx < 0) return;
    const k = at(e, el);
    if (k !== dragIdx) { dragIdx = k; go(k); }
  }
  function onpointerup(e: PointerEvent): void {
    if (touch && touchIntent(e.clientX - touch.x, e.clientY - touch.y, true) === 'commit') go(at(e, e.currentTarget as HTMLElement));
    end();
  }
  const end = (): void => { dragIdx = -1; touch = null; };
</script>

<div class="scrub" class:tall={!!bars} role="slider" tabindex="0" aria-label={label} aria-valuemin={0} aria-valuemax={Math.max(0, n - 1)}
  aria-valuenow={Math.max(0, idx)} aria-valuetext={text} style:background={shade}
  {onkeydown} {onpointerdown} {onpointermove} {onpointerup} onpointercancel={end} onlostpointercapture={end}>
  {#if points}
    <svg viewBox="0 0 {n} 62" preserveAspectRatio="none" aria-hidden="true">
      <polyline {points} />
    </svg>
  {/if}
  <div class="win" style:left={pct(left)} style:width={pct(width)}></div>
  {#if nowAt !== null}<div class="now" style:left={pct(nowAt)}></div>{/if}
  <div class="handle" style:left={pct(left)}></div>
  {#if bars}
    <div class="bars" role={barsLabel ? 'img' : undefined} aria-label={barsLabel} aria-hidden={barsLabel ? undefined : 'true'}>
      {#each cells as c, k (c.utc)}
        {@const sc = bars[k]}
        <span aria-hidden="true" class="bar {sc === null || sc === undefined ? 'lx' : labelOf(sc)[0]}" class:inwin={c.utc + HALF > value && c.utc < winEnd}
          style:height={(sc === null || sc === undefined ? 6 : Math.max(6, Math.round(sc))) + '%'}></span>
      {/each}
    </div>
  {/if}
  <div class="cells" role={stripLabel ? 'img' : undefined} aria-label={stripLabel} aria-hidden={stripLabel ? undefined : 'true'}>
    {#each cells as c, k (c.utc)}
      <span aria-hidden="true" class="cell {c.level === null ? 'lx' : 'l' + c.level}" class:sel={k === idx} class:inwin={c.utc + HALF > value && c.utc < winEnd}></span>
    {/each}
  </div>
</div>

<style>
  .scrub {
    position: relative; height: 62px; border-radius: 6px; cursor: pointer;
    touch-action: pan-y; user-select: none; -webkit-user-select: none;
  }
  .scrub:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
  svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  polyline {
    fill: none; stroke: var(--fg); stroke-opacity: 0.5; stroke-width: 1.5; stroke-dasharray: 4 3;
    vector-effect: non-scaling-stroke;
  }
  .win {
    position: absolute; top: 0; bottom: 0; border-radius: 4px; pointer-events: none;
    background: color-mix(in srgb, var(--accent) 14%, transparent); box-shadow: inset 0 0 0 2px var(--accent);
  }
  .handle {
    position: absolute; top: -3px; bottom: -3px; width: 3px; margin-left: -1px; border-radius: 2px;
    background: var(--fg); pointer-events: none;
  }
  .now {
    position: absolute; top: 0; bottom: 0; width: 0; margin-left: -1px; pointer-events: none;
    border-left: 2px dotted color-mix(in srgb, var(--fg) 70%, transparent);
  }
  .cells { position: absolute; left: 0; right: 0; bottom: 4px; display: flex; gap: 1px; height: 12px; padding: 0 2px; pointer-events: none; }
  .cell { flex: 1; min-width: 0; border-radius: 2px; }
  /* With a fish's bars (the spot screen): taller, with a taller fishability strip so it reads first, the bars above it
     (a soft tint outside the chosen window, full strength inside), and the chosen half hour outlined. */
  .scrub.tall { height: 120px; }
  .tall .cells { height: 18px; }
  .tall .handle, .tall .now { z-index: 1; }
  .tall .cell.sel { outline: 2px solid var(--fg); outline-offset: 1px; }
  .bars {
    position: absolute; left: 0; right: 0; top: 6px; bottom: 26px; display: flex; align-items: flex-end; gap: 1px; padding: 0 2px;
    pointer-events: none;
  }
  .bar { flex: 1; min-width: 0; border-radius: 2px 2px 0 0; background: color-mix(in srgb, var(--c) 35%, var(--surface)); }
  .bar.inwin { background: var(--c); }
  .bar.lk2 { --c: var(--accent); }
  .bar.lk1 { --c: color-mix(in srgb, var(--accent) 50%, var(--muted)); }
  .bar.lk0 { --c: color-mix(in srgb, var(--muted) 45%, var(--surface)); }
  /* No forecast for the half hour: no score to tint. */
  .bar.lx, .bar.lx.inwin { background: color-mix(in srgb, var(--line) 80%, var(--surface)); }
  .l0 { background: color-mix(in srgb, var(--good) 80%, var(--surface)); }
  .l1 { background: color-mix(in srgb, var(--warn) 80%, var(--surface)); }
  .l2 { background: color-mix(in srgb, var(--bad) 80%, var(--surface)); }
  .l3 { background: repeating-linear-gradient(45deg, var(--bad) 0 3px, var(--surface) 3px 6px); }
  .lx { background: color-mix(in srgb, var(--line) 80%, var(--surface)); }
</style>
