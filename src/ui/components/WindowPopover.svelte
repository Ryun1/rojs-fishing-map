<!-- The "3 h · Any fish" button and its popover: any date (legacy #f-date; the day strip only covers the forecast's 7
     days), and the window length and the fish to rate for, saved to the preferences.
     Non-modal: Escape, Done, a tap outside or tabbing away closes it; Escape and Done return focus to the button. -->
<script lang="ts">
  import { tick } from 'svelte';
  import { SPECIES } from '../../engine/data';
  import type { Len } from '../../engine/live';
  import { app, setPrefs, setWhen } from '../store.svelte';
  import { sameTimeOn } from '../timebar';

  const LENS: Len[] = [1, 2, 3, 4, 6];
  const uid = 'wp' + Math.random().toString(36).slice(2, 8);

  let open = $state(false);
  let wrap: HTMLElement | undefined = $state();
  let trigger: HTMLButtonElement | undefined = $state();
  let panel: HTMLElement | undefined = $state();

  /* The chosen date, kept as the same time of day when another date is typed. Outside the forecast nothing is rated
     ("No forecast"); the tide, sun, moon and season still show, and typed values rate any date. */
  const dateValue = $derived(app.at.local.slice(0, 10));
  function pickDate(e: Event): void {
    const v = (e.currentTarget as HTMLInputElement).value;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    if (!m) return;
    setWhen(sameTimeOn(+m[1], +m[2], +m[3], app.when));
  }

  const fishName = $derived(SPECIES.filter(s => s.id === app.fish)[0]?.name ?? 'Any fish');

  async function show(): Promise<void> {
    open = true;
    await tick();
    panel?.querySelector<HTMLInputElement>('input:checked')?.focus();
  }
  function close(refocus: boolean): void {
    open = false;
    if (refocus) trigger?.focus();
  }
  function onfocusout(e: FocusEvent): void {
    const to = e.relatedTarget;
    if (open && to instanceof Node && wrap && !wrap.contains(to)) close(false);
  }

  /* While open: a tap anywhere outside closes it, and Escape anywhere inside (the trigger too) closes it and returns
     focus to the trigger. */
  $effect(() => {
    if (!open || !wrap) return;
    const box = wrap;
    const away = (e: PointerEvent): void => { if (e.target instanceof Node && !box.contains(e.target)) close(false); };
    const esc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
    };
    document.addEventListener('pointerdown', away);
    box.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); box.removeEventListener('keydown', esc); };
  });
</script>

<div class="wrap" bind:this={wrap} {onfocusout}>
  <button bind:this={trigger} type="button" class="pill trigger" aria-haspopup="dialog" aria-expanded={open} aria-controls={uid}
    onclick={() => (open ? close(false) : void show())}>
    <span class="txt">{app.len} h · {fishName}</span>
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"></path></svg>
  </button>
  {#if open}
    <div bind:this={panel} id={uid} class="pop" role="dialog" aria-label="Date, window and fish" tabindex="-1">
      <div class="date">
        <label for="{uid}-date">Date</label>
        <input id="{uid}-date" type="date" value={dateValue} onchange={pickDate} />
      </div>
      <fieldset>
        <legend>Length</legend>
        <div class="opts lens">
          {#each LENS as l (l)}
            <label><input type="radio" name="{uid}-len" value={l} checked={app.len === l} onchange={() => setPrefs({ len: l })} /><span>{l} h</span></label>
          {/each}
        </div>
      </fieldset>
      <fieldset>
        <legend>Fish for</legend>
        <div class="opts fish">
          <label><input type="radio" name="{uid}-fish" value="" checked={app.fish === ''} onchange={() => setPrefs({ fish: '' })} /><span>Any fish</span></label>
          {#each SPECIES as sp (sp.id)}
            <label><input type="radio" name="{uid}-fish" value={sp.id} checked={app.fish === sp.id} onchange={() => setPrefs({ fish: sp.id })} /><span>{sp.name}</span></label>
          {/each}
        </div>
      </fieldset>
      <button type="button" class="done" onclick={() => close(true)}>Done</button>
    </div>
  {/if}
</div>

<style>
  .wrap { position: static; min-width: 0; max-width: 100%; }
  .trigger {
    display: flex; align-items: center; gap: 4px; max-width: 100%;
    border-color: var(--accent); background: transparent; color: var(--accent); font-weight: 600;
  }
  .txt { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pop {
    position: absolute; z-index: 20; right: 16px; top: calc(100% - 8px); width: min(340px, calc(100% - 32px));
    display: flex; flex-direction: column; gap: 14px; padding: 14px;
    border: 1px solid var(--line); border-radius: 10px; background: var(--surface); color: var(--fg);
    box-shadow: 0 8px 24px color-mix(in srgb, var(--fg) 18%, transparent);
  }
  .pop:focus { outline: none; }
  fieldset { border: 0; margin: 0; padding: 0; min-width: 0; }
  legend { padding: 0; margin-bottom: 6px; font-size: 13px; font-weight: 600; color: var(--muted); }
  .opts { display: flex; flex-wrap: wrap; gap: 6px; }
  .date { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .date label { font-size: 13px; font-weight: 600; color: var(--muted); }
  .date input {
    position: static; opacity: 1; min-height: 44px; padding: 0 10px; border-radius: 8px; border: 1px solid var(--line);
    background: var(--bg); color: var(--fg); font: 500 14px var(--font-data); cursor: pointer;
  }
  .opts label { position: relative; }
  .opts input { position: absolute; inset: 0; opacity: 0; margin: 0; cursor: pointer; }
  label span {
    display: flex; align-items: center; min-height: 44px; padding: 0 14px; border-radius: 999px;
    border: 1px solid var(--line); background: var(--bg); font-size: 14px; font-weight: 500;
  }
  input:checked + span { background: var(--accent); border-color: var(--accent); color: var(--accent-ink); }
  input:focus-visible + span { outline: 2px solid var(--accent); outline-offset: 2px; }
  .done {
    align-self: flex-end; min-height: 44px; padding: 0 18px; border-radius: 999px; border: 0;
    background: var(--accent); color: var(--accent-ink); font-weight: 600; cursor: pointer;
  }
</style>
