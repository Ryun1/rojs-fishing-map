<!-- The week: how fishable each spot is for every part of each day, from the live forecast. Not available with typed
     values or without a forecast (legacy renderWeek). -->
<script lang="ts">
  import { SPOTS } from '../../engine/data';
  import type { WeekDay } from '../../engine/forecast';
  import { LEVELS } from '../../engine/rating';
  import { DAYS } from '../../engine/time';
  import { announce } from '../a11y';
  import WeekGrid from '../components/WeekGrid.svelte';
  import { pickSlot } from '../week';
  import { go } from '../router.svelte';
    import { app, setPrefs, setWhen, useForecast } from '../store.svelte';

  const days = $derived((app.week ?? []).filter(d => d.row.some(r => r.some(v => v !== null))));
  const date = $derived(app.at.local.slice(0, 10));

  /* Legacy pickWeek: the part of the day with the best level, the whole part as the window. */
  function pick(day: WeekDay, si: number): void {
    const p = pickSlot(day, si), spot = SPOTS[si];
    setPrefs({ len: p.len });
    app.spot = spot.id;
    setWhen(p.start, false);
    const word = p.level === null ? 'no forecast' : LEVELS[p.level];
    announce(spot.name + ', ' + DAYS[new Date(Date.UTC(day.y, day.m - 1, day.d)).getUTCDay()] + ' ' + day.d + ', ' + p.name + ': ' + word);
    go('/spot/' + spot.id);
  }
</script>

<section class="week" aria-labelledby="h-week">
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
    <p class="fine">Each box is morning, afternoon and evening (06–12, 12–18, 18–22), rated by its worst hour. Tap one to look at that spot and time.</p>
  {/if}
</section>

<style>
  .week { display: flex; flex-direction: column; gap: 10px; padding: 16px; }
  h2 { margin: 0; font-size: 24px; line-height: 1.05; }
  .card { padding: 6px 4px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); }
  .msg { margin: 0; color: var(--muted); }
  .fine { margin: 0; font-size: 12.5px; color: var(--muted); }
  .linkbtn {
    display: inline-flex; align-items: center; min-height: 44px; padding: 0; border: 0; background: none; color: var(--accent);
    font-weight: 600; text-decoration: underline; text-underline-offset: 3px; cursor: pointer;
  }
</style>
