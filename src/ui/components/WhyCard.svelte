<!-- Why the spot has its rating at the chosen time (legacy detailHtml): the reasons, or the all-clear line, the spot's
     hazard note (unless `hideHazard`: the spot screen shows it outside the fold) and where the values came from. With
     no forecast it says the spot is not rated and offers typed values instead. -->
<script lang="ts">
  import type { Cond } from '../../engine/conditions';
  import type { Spot, When } from '../../engine/types';
  import { hm } from '../../engine/time';
  import { notRated, sourceLine } from '../spot';

  let { spot, c, when, end, hideHazard = false, onmanual }: {
    spot: Spot; c: Cond; when: When;
    /** Leave out the hazard note, when the screen shows it elsewhere. */
    hideHazard?: boolean;
    /** The loaded forecast's last hour in words, when one is in use; said when this time is past it. */
    end: string | null;
    onmanual: () => void;
  } = $props();

  const rt = $derived(c.raw ? c.rating : null);
</script>

<section class="why-card" aria-labelledby="h-why">
  {#if rt}
    <h2 id="h-why">Why {rt.label} at {hm(when.t)}</h2>
    <ul class="reasons">
      {#each rt.why.length ? rt.why : [rt.ok] as w, k (k)}<li>{w}</li>{/each}
    </ul>
  {:else}
    <h2 id="h-why">Not rated</h2>
    <p class="msg">{notRated(end)} <button type="button" class="linkbtn" onclick={onmanual}>Enter conditions by hand</button></p>
  {/if}
  {#if spot.hazard && !hideHazard}<p class="hazard">{spot.hazard}</p>{/if}
  {#if rt}<p class="fine">{sourceLine(c, when)}</p>{/if}
</section>

<style>
  .why-card {
    display: flex; flex-direction: column; gap: 8px; padding: 14px;
    border-radius: 10px; border: 1px solid var(--line); background: var(--surface);
  }
  h2 {
    font: 600 11px/1.3 var(--font-body); letter-spacing: 0.12em; text-transform: uppercase; color: var(--muted);
  }
  .reasons { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 4px; font-size: 14px; }
  .msg { margin: 0; font-size: 14px; }
  .hazard { margin: 0; padding: 6px 10px; border-left: 3px solid var(--warn); font-size: 13.5px; }
  .fine { margin: 0; font-size: 12.5px; color: var(--muted); }
  .linkbtn {
    display: inline-flex; align-items: center; min-height: 44px; padding: 0; border: 0; background: none; color: var(--accent);
    font-weight: 600; text-decoration: underline; text-underline-offset: 3px; cursor: pointer;
  }
</style>
