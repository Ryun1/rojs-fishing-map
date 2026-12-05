<script lang="ts">
  import ThemeChoice from '../components/ThemeChoice.svelte';
  import { app, useForecast, useManual } from '../store.svelte';
  import { cameFrom, go } from '../router.svelte';
  import { LIMITS, SPOTS } from '../../engine/data';
  import { tideAt } from '../../engine/tide';
  import type { TideState } from '../../engine/types';

  const COMPASS = [['0', 'N'], ['45', 'NE'], ['90', 'E'], ['135', 'SE'], ['180', 'S'], ['225', 'SW'], ['270', 'W'], ['315', 'NW']] as const;
  const FORCES = Array.from({ length: 13 }, (_, i) => i);
  const TIDES: { value: TideState; label: string }[] = [
    { value: 'rising', label: 'Rising' }, { value: 'falling', label: 'Falling' },
    { value: 'high', label: 'Slack high' }, { value: 'low', label: 'Slack low' },
  ];

  /* What the Tide box shows: the typed state, or the computed one at the chosen time. */
  /* The chosen spot's tide lag, so it agrees with that spot's own screen. */
  const lag = $derived(SPOTS.find(s => s.id === app.spot)?.tideLag ?? 0);
  const tide = $derived(app.tideOverride ?? tideAt(app.when, lag)?.state ?? 'rising');

  const L = LIMITS;
  /* Each limit applies from that value up, as the spot screen's "Limits used here" says. */
  const limitsLine = 'The limits used by default: Unsafe: waves from ' + L.unsafeWave + ' m, wind force from ' + L.unsafeWind + ', gusts force from ' + L.unsafeGust + '. Poor: waves from ' + L.poorWave + ' m, wind force from ' + L.poorWind +
    ' (' + L.poorOnshoreWind + ' onshore), gusts force from ' + L.poorGust + '. Fair: waves from ' + L.fairWave + ' m, wind force from ' + L.fairWind +
    ' (' + L.fairOnshoreWind + ' onshore), gusts force from ' + L.fairGust + '. After dark every wave limit is ' + L.nightWaveCut +
    ' m lower, scaled up for long swell by the same period factor as the height. Swell longer than ' + L.surgeRefPeriod + ' s counts as higher (height times period / ' + L.surgeRefPeriod + ', up to ' + L.surgeMax + ' times). Each spot can have its own, shown on its screen.';

  const noSwell = $derived(app.manual.waveH === null);
  function rate(): void { useManual(); go('/'); }

  /* Back to the forecast, as on the Week screen: steps back in history when the forecast opened this page. */
  function back(e: MouseEvent): void {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (cameFrom() === 'home') history.back(); else go('/');
  }
</script>

{#snippet chevron()}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>{/snippet}

<section class="screen">
  <div class="top">
    <a class="back" href="#/" onclick={back}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>Forecast</a>
    <h2>About</h2>
  </div>

  <section class="card" aria-labelledby="h-manual">
    <h3 id="h-manual">Enter conditions by hand</h3>
    <p class="msg">For when there is no connection, or to try "what if". These open-sea values are applied to every spot, then reduced for each spot's shelter. Press "Rate the spots with these values" to use them, until you press "Use the forecast again" or refresh the forecast.</p>
    <div class="grid">
      <div class="field"><label for="f-temp">Sea temp &deg;C</label><input type="number" id="f-temp" step="0.1" min="8" max="30" inputmode="decimal" bind:value={app.manual.sst} /></div>
      <div class="field"><label for="f-wave">Swell height m</label><input type="number" id="f-wave" step="0.1" min="0" max="12" inputmode="decimal" bind:value={app.manual.waveH} /></div>
      <div class="field"><label for="f-dir">Swell from</label>
        <select id="f-dir" bind:value={app.manual.waveDir}>{#each COMPASS as [v, n] (v)}<option value={+v}>{n}</option>{/each}</select></div>
      <div class="field"><label for="f-per">Swell period s</label><input type="number" id="f-per" step="1" min="2" max="25" inputmode="numeric" bind:value={app.manual.wavePer} /></div>
      <div class="field"><label for="f-wind">Wind (Beaufort)</label>
        <select id="f-wind" bind:value={app.manual.windF}>{#each FORCES as f (f)}<option value={f}>F{f}</option>{/each}</select></div>
      <div class="field"><label for="f-wdir">Wind from</label>
        <select id="f-wdir" bind:value={app.manual.windDir}>{#each COMPASS as [v, n] (v)}<option value={+v}>{n}</option>{/each}</select></div>
      <div class="field"><label for="f-tide">Tide</label>
        <select id="f-tide" value={tide} onchange={e => { app.tideOverride = e.currentTarget.value as TideState; }}>
          {#each TIDES as t (t.value)}<option value={t.value}>{t.label}</option>{/each}
        </select></div>
    </div>
    <div class="actions">
      <button class="btn" type="button" onclick={rate} disabled={noSwell}>Rate the spots with these values</button>
      {#if app.tideOverride}<button class="btn ghost" type="button" onclick={() => { app.tideOverride = null; }}>Use computed tide</button>{/if}
      {#if app.source === 'manual' && app.live}<button class="btn ghost" type="button" onclick={useForecast}>Use the forecast again</button>{/if}
    </div>
    <p class="hint" role="status">{#if noSwell}Enter a swell height to rate the spots.{/if}</p>
  </section>

  <section class="card" aria-labelledby="h-theme"><h3 id="h-theme" class="sr-only">Appearance</h3><ThemeChoice /></section>

  <section class="how" aria-labelledby="h-how">
    <h3 id="h-how">How the ratings and scores work</h3>
    <ul class="howto">
      <li><details open><summary>Fishability{@render chevron()}</summary><p><b>Fishability</b> (Good, Fair, Poor, Unsafe) describes the forecast for the open sea near each spot, reduced for the spot's shelter. It cannot see a rogue set, a wet ledge or surge in a gully. Look at the sea before you go down, and more so at night.</p></details></li>
      <li><details><summary>Waves and shelter{@render chevron()}</summary><p>Waves: each spot has the wind and swell directions that reach it from open ocean, and those that only cross a channel to Faial or São Jorge. Swell from the open sector counts in full; swell across a channel counts about a third, and swell from behind the island counts for little, because some always wraps around headlands. Longer-period swell bends round headlands more, so a sheltered spot gets more of a 12 to 14 s swell than of a short one. Wind waves count a little more across a channel. A second swell train from another direction is counted by its own direction, and any wave height the model's swell trains do not account for is counted by the direction the waves come from overall. Long swell surges higher up the rocks than its height suggests, so each swell train's height is multiplied by its own period divided by {L.surgeRefPeriod} s (never less than 1, never more than {L.surgeMax}) before it is compared with the limits: 1.3 m at 14 s counts as about 2 m. Wind chop is not adjusted. After dark the night cut is scaled the same way.</p></details></li>
      <li><details><summary>Wind{@render chevron()}</summary><p>Wind is called onshore when it blows within 60 degrees of straight at the spot, offshore when it blows from behind, and cross otherwise. Onshore wind has lower limits. Wind is shown on the Beaufort scale (force 0 to 12); the forecast comes in km/h and is converted.</p></details></li>
      <li><details><summary>Official warnings{@render chevron()}</summary><p>Official IPMA warnings for the central group are checked: an orange or red sea warning makes every spot Unsafe; a yellow sea warning makes spots open to the swell Unsafe and the rest no better than Poor; any wind warning makes every spot no better than Poor. A yellow thunderstorm warning makes every spot no better than Poor, and an orange or red one makes every spot Unsafe, because of the lightning risk on open rock. Warning times are read as UTC, which is inferred from IPMA's feed and not stated in its documentation.</p></details></li>
      <li><details><summary>Default limits{@render chevron()}</summary><p id="limitsline">{limitsLine}</p></details></li>
      <li><details><summary>Where the forecast comes from{@render chevron()}</summary><p>Wind comes from the Open-Meteo forecast over the sea next to each spot. Waves come from the Open-Meteo marine model at a point a few kilometres off the right coast. Both are on grids of about 8 to 9 km, so wind funnelling and shelter behind the mountain are not modelled. Spot positions and facings come from the OpenStreetMap coastline and have not been checked on the ground.</p></details></li>
      <li><details><summary>Fish scores{@render chevron()}</summary><p>Each species gets a score from 0 to 100: how often it is caught from the shore, times how much it is in season (the monthly values are read on the 15th of each month and blended smoothly between, so the season changes day by day rather than jumping at month end), times how active it is at this time of day, times how well this spot suits it, times a small adjustment for the conditions. Because the parts are multiplied, a fish that is out of season or asleep cannot score high however good the rest is, and nor can one that is rarely caught from the shore when fish are compared. Each part is labelled. Measured: the season curves, from 32 years of monthly fish-auction landings on Pico (SREA, 1994 to 2025; commercial boat catches, so a rough guide to when each fish is around rather than when it bites from the shore), and the time of day for sargo, veja and moray (tracking studies and the 2004–05 Faial/Pico shore survey). Estimated: how often each fish is caught from the shore, how well each spot suits it, the time of day for bicuda (the studies disagree) and the others, and whether warmer or cooler water than normal for the date helps; the sea starts to count from 0.5 °C off its 1991 to 2020 average and counts fully from 2.5 °C. Angler lore: swell and tide (the tide part follows how fast the tide is flowing, so it counts least around high and low water), which can move a score by a few points at most. Wind is left to the fishability rating.</p></details></li>
      <li><details><summary>How spots are ordered{@render chevron()}</summary><p>Spots are ordered by how good the window is: each Good, Fair or Poor half hour counts in full, three quarters or two fifths of the fish score (the average of the three best fish), averaged over the window. A spot with any Unsafe half hour goes below every spot without one.</p></details></li>
      <li><details><summary>Colours{@render chevron()}</summary><p>Colours: green, amber and red always mean fishability (Good, Fair, Poor, Unsafe). How likely a fish is uses teal, worded Likely (70 and up), Possible (45 to 69) and Unlikely. Open a spot and tap a fish to see what went into its score.</p></details></li>
      <li><details><summary>This week{@render chevron()}</summary><p>This week (from Home's See the week link) shows the worst fishability in each part of each day: morning 06:00 to 12:00, afternoon 12:00 to 18:00 and evening 18:00 to 22:00. Tap a box to look at that time and spot. Days further out are shown fainter because the forecast is less certain there.</p></details></li>
      <li><details><summary>When there is no forecast{@render chevron()}</summary><p>With no forecast for the chosen time, spots are not rated: the app never fills the gap with made-up values. Tide, light and the fish in season are still shown, and the fish are ranked by season alone.</p></details></li>
      <li><details><summary>Pictures and the moon{@render chevron()}</summary><p>Species pictures are from your own catches where there is one (amberjack, barracuda, bluefish, bonito, sargo and veja); the other fish are drawings. Moon phase is shown for planning only; it does not change any rating or score.</p></details></li>
      <li><details><summary>Tide{@render chevron()}</summary><p>Tide is computed on the phone for Horta from published tidal constants, for any date and with no connection, and matches the official Instituto Hidrográfico table to within a few minutes and about 5 cm. It is the astronomical tide only: wind and air pressure can move the real sea level. São Roque uses the Instituto Hidrográfico secondary-port difference for Cais do Pico (+28 min after Horta); every other spot uses Horta's times. Tidal constants: <a href="https://www.seanoe.org/data/00980/109129/" target="_blank" rel="noopener">TICON-4</a> (Hart-Davis, Dettmering and Seitz, CC BY 4.0).</p></details></li>
      <li><details><summary>Sources{@render chevron()}</summary><p>Sources: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> (wind and waves), <a href="https://www.ipma.pt/" target="_blank" rel="noopener">IPMA</a> (warnings), <a href="https://srea.azores.gov.pt/" target="_blank" rel="noopener">SREA</a> (landings), map &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>.</p></details></li>
    </ul>
  </section>
</section>

<style>
  .screen { padding: 16px; display: flex; flex-direction: column; gap: 16px; }
  .top { display: flex; flex-direction: column; gap: 10px; }
  .back {
    align-self: flex-start; display: flex; align-items: center; gap: 4px; min-height: 44px;
    color: var(--accent); text-decoration: none; font-weight: 600; font-size: 14px;
  }
  .back svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  h2 { margin: 0; font-size: 24px; line-height: 1.05; }
  h3 { font-size: 19px; margin-bottom: 8px; }
  .card { background: var(--surface); border: 1px solid var(--line); border-radius: 12px; padding: 14px; }
  .msg { margin: 0 0 12px; color: var(--muted); font-size: 14px; }
  .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  label { font-size: 13px; font-weight: 600; color: var(--muted); }
  input, select { width: 100%; min-height: 44px; padding: 0 10px; font: inherit; color: var(--fg); background: var(--bg); border: 1px solid var(--line); border-radius: 8px; }
  .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
  .btn { min-height: 44px; padding: 0 16px; border-radius: 999px; border: 1px solid var(--accent); background: var(--accent); color: var(--accent-ink); font-weight: 600; cursor: pointer; }
  .btn.ghost { background: transparent; color: var(--accent); }
  .hint { margin: 8px 0 0; font-size: 14px; color: var(--muted); }
  .hint:empty { display: none; }
  .btn:disabled { opacity: 0.5; cursor: not-allowed; }
  /* One fold per topic, drawn like the folds on the Spot screen. */
  .howto {
    list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column;
    border-radius: 10px; border: 1px solid var(--line); background: var(--surface);
  }
  .howto li + li { border-top: 1px solid var(--line); }
  summary {
    display: flex; justify-content: space-between; align-items: center; gap: 12px; min-height: 48px; padding: 0 14px;
    font: 600 14.5px var(--font-body); color: var(--fg); cursor: pointer; list-style: none;
  }
  summary::-webkit-details-marker { display: none; }
  summary svg { width: 16px; height: 16px; fill: none; stroke: var(--muted); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; flex: none; }
  details[open] > summary svg { transform: rotate(180deg); }
  .howto p { margin: 0; padding: 0 14px 14px; max-width: 60ch; font-size: 14px; line-height: 1.55; overflow-wrap: anywhere; }
  @media (prefers-reduced-motion: no-preference) {
    summary svg { transition: transform 0.2s ease; }
  }
</style>
