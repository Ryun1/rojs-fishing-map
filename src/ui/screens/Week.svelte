<!-- The week: how fishable each spot is for every part of each day, from the live forecast. Not available with typed
     values or without a forecast (legacy renderWeek). -->
<script lang="ts">
  import { SPOTS } from '../../engine/data';
  import type { WeekDay } from '../../engine/forecast';
  import LevelIcon from '../components/LevelIcon.svelte';
  import WeekGrid from '../components/WeekGrid.svelte';
  import { pickSlot } from '../week';
  import { cameFrom, go } from '../router.svelte';
  import { LEVELS } from '../../engine/rating';
  import { app, setWhen, useForecast } from '../store.svelte';

  const days = $derived((app.week ?? []).filter(d => d.row.some(r => r.some(v => v !== null))));
  const date = $derived(app.at.local.slice(0, 10));
  /* The key names "No forecast" only when a box has a part without one. */
  const anyNone = $derived(days.some(d => d.row.some(r => r.some(v => v === null))));

  /* Back to the forecast. Steps back in history when the forecast opened this page. */
  function back(e: MouseEvent): void {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (cameFrom() === 'home') history.back(); else go('/');
  }

  /* Legacy pickWeek: the part of the day with the best level, the whole part as the window. The window length is not
     saved as a preference (legacy did not), and nothing is announced: the spot screen focuses its heading. */
  function pick(day: WeekDay, si: number): void {
    const p = pickSlot(day, si), spot = SPOTS[si];
    app.len = p.len;
    app.spot = spot.id;
    setWhen(p.start, false);
    go('/spot/' + spot.id);
  }
</script>

<section class="week" aria-labelledby="h-week">
  <a class="back" href="#/" onclick={back}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>Forecast</a>
  <h2 id="h-week">This week</h2>
  {#if app.source === 'manual'}
    <p class="msg">The week comes from the live forecast, and you are using your own values.
      {#if app.live}<button type="button" class="linkbtn" onclick={useForecast}>Use the forecast again</button>{/if}</p>
  {:else if !app.live}
    <p class="msg">{app.loading ? 'Loading the forecast…' : 'No forecast loaded, so there is no week to show.'}</p>
  {:else if !days.length}
    <p class="msg">The saved forecast does not reach today. Refresh it.</p>
  {:else}
    <div class="card"><WeekGrid {days} {date} spot={app.spot} onpick={pick} /></div>
    <div class="key">
      {#each [0, 1, 2, 3, ...(anyNone ? [null] : [])] as k (k)}
        <span><LevelIcon level={k} />{k === null ? 'No forecast' : LEVELS[k]}</span>
      {/each}
    </div>
    <p class="fine">Each box is morning, afternoon and evening, top to bottom (06–12, 12–18, 18–22), rated by its worst hour. Tap one to look at that spot and time. Days further out are fainter because the forecast is less certain there.</p>
  {/if}
</section>

<style>
  .week { display: flex; flex-direction: column; gap: 10px; padding: 16px; }
  .back {
    align-self: flex-start; display: flex; align-items: center; gap: 4px; min-height: 44px;
    color: var(--accent); text-decoration: none; font-weight: 600; font-size: 14px;
  }
  .back svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  h2 { margin: 0; font-size: 24px; line-height: 1.05; }
  .card { padding: 6px 4px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); }
  .msg { margin: 0; color: var(--muted); }
  .key { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; padding: 0 4px; font-size: 12.5px; color: var(--muted); }
  .key span { display: inline-flex; align-items: center; gap: 5px; }
  .fine { margin: 0; font-size: 12.5px; color: var(--muted); }
  .linkbtn {
    display: inline-flex; align-items: center; min-height: 44px; padding: 0; border: 0; background: none; color: var(--accent);
    font-weight: 600; text-decoration: underline; text-underline-offset: 3px; cursor: pointer;
  }
</style>
