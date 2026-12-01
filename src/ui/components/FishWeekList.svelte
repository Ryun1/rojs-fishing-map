<!-- A fish's best half hour on each of the next 7 days (engine fishWeek), at any spot rated Good or Fair. It is worked out
     only here, after the screen has painted, and remembered; a short note shows while it is worked out. A day opens that
     spot at that time. With typed values or no forecast there is nothing to show. -->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { FishDay } from '../../engine/forecast';
  import { labelOf } from '../../engine/species';
  import { hmLocal } from '../../engine/time';
  import { bestWeek, cachedWeek, NO_SPOT, weekKey } from '../fishview';
  import { go } from '../router.svelte';
  import { app, setWhen } from '../store.svelte';
  import { dayLabel } from '../timebar';
  import Badge from './Badge.svelte';

  let { fishId }: { fishId: string } = $props();

  const usable = $derived(app.source !== 'manual' && !!app.live);
  const key = $derived(usable ? weekKey(fishId, app.ctx, app.now, app.tideOverride) : '');
  let week = $state.raw<FishDay[] | null>(null);
  let busy = $state(false);

  $effect(() => {
    const k = key;
    if (!k) { week = null; busy = false; return; }
    const hit = cachedWeek(k);
    if (hit) { week = hit; busy = false; return; }
    const [id, ctx, now, tide] = untrack(() => [fishId, app.ctx, app.now, app.tideOverride] as const);
    week = null; busy = true;
    /* Let the screen paint first (with the note), then work it out (about 125 ms the first time). */
    let done = false, timer = 0;
    const raf = requestAnimationFrame(() => {
      timer = window.setTimeout(() => {
        if (done) return;
        week = bestWeek(id, ctx, now, tide);
        busy = false;
      }, 0);
    });
    return () => { done = true; cancelAnimationFrame(raf); clearTimeout(timer); };
  });

  const date = (s: string): { y: number; m: number; d: number } => {
    const [y, m, d] = s.split('-').map(Number);
    return { y, m, d };
  };

  function pick(b: NonNullable<FishDay['best']>): void {
    setWhen(b.utc, false);
    app.spot = b.spot.id;
    /* No announcement: the spot screen focuses its heading. */
    go('/spot/' + b.spot.id);
  }
</script>

<section class="week-section" aria-labelledby="h-week" aria-busy={busy}>
  <h3 id="h-week">Best time each day</h3>
  {#if !usable}
    <p class="msg">Needs a forecast.{#if app.source === 'manual'}{' '}The best days come from the 7-day forecast, so they are not worked out from typed values.{/if}</p>
  {:else}
    <p class="msg">The best half hour from 05:00 to 23:00 at any spot rated Good or Fair. The scores rate the fish against its own best, leaving out how often it is caught from the shore. Tap a day to open that spot then.</p>
    <!-- One live region that stays in place, so the change of text is read out. -->
    <p class="loading" class:idle={!busy} role="status">{busy ? 'Finding the best time each day…' : ''}</p>
    {#if week}
      <ol class="week">
        {#each week as fd (fd.date)}
          <li>
            {#if fd.best}
              {@const b = fd.best}
              {@const lk = labelOf(b.score)}
              <button type="button" class="row" onclick={() => pick(b)}>
                <span class="day">{dayLabel(date(fd.date))}</span>
                <span class="sr-only">{', at '}</span><span class="time">{hmLocal(b.utc)}</span>
                <span class="sr-only">{', '}</span><span class="where"><span class="spotname">{b.spot.name}</span> <Badge level={b.level} /></span>
                <span class="sr-only">{', score '}</span><span class="score {lk[0]}"><span class="num">{b.score}</span><small>{lk[1]}</small></span>
              </button>
            {:else}
              <div class="row none">
                <span class="day">{dayLabel(date(fd.date))}</span>
                <span class="sr-only">{': '}</span><span class="where">{!fd.remaining ? 'No time left today' : fd.covered ? NO_SPOT : 'No forecast'}</span>
              </div>
            {/if}
          </li>
        {/each}
      </ol>
    {/if}
  {/if}
</section>

<style>
  .week-section { display: flex; flex-direction: column; gap: 8px; }
  h3 { font-size: 20px; }
  .msg, .loading { margin: 0; font-size: 14px; color: var(--muted); }
  .loading.idle { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); }
  .week { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  .row {
    width: 100%; min-height: 44px; display: grid; grid-template-columns: minmax(0, 1fr) auto auto;
    grid-template-areas: 'day time score' 'where where score'; gap: 2px 12px; align-items: center;
    padding: 10px 12px; border-radius: 8px; border: 1px solid var(--line); background: var(--surface);
    color: var(--fg); text-align: left;
  }
  button.row { cursor: pointer; }
  button.row:hover { border-color: var(--accent); }
  .day { grid-area: day; font: 500 14px var(--font-data); }
  .time { grid-area: time; font: 500 14px var(--font-data); }
  .where { grid-area: where; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; font-size: 14px; }
  .none .where { color: var(--muted); }
  .score { grid-area: score; display: flex; flex-direction: column; align-items: flex-end; line-height: 1.1; min-width: 3.5em; }
  .num { font: 500 20px var(--font-data); }
  .score small { font: 600 11.5px/1.3 var(--font-body); color: var(--muted); }
  .score.lk2 small, .score.lk1 small { color: var(--accent); }
</style>
