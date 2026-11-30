<!-- The answer first: the engine's summary (legacy renderSummary, the same words from summaryParts), with the IPMA
     warning banner, the warnings note and the "your own conditions" banner above it.
     Inside .sum, sibling tags touch on purpose: the text must join exactly as the legacy markup did. -->
<script lang="ts">
  import type { Summary } from '../../engine/forecast';
  import { summaryParts, type SummaryTextOpts } from '../../engine/text';
  import type { When } from '../../engine/types';
  import Badge from './Badge.svelte';

  let { s, when, opts, warning, note, manual, hasLive, onshow, onretry, onmanual, onforecast }: {
    s: Summary;
    when: When;
    opts: SummaryTextOpts;
    /** The warnings in force, in words (after "IPMA warning in force:"); null for none. */
    warning: string | null;
    /** The warnings note; '' hides it. */
    note: string;
    /** Typed values are in use. */
    manual: boolean;
    /** A forecast is loaded (the manual banner's button then goes back to it). */
    hasLive: boolean;
    onshow: (id: string) => void;
    onretry: () => void;
    onmanual: () => void;
    onforecast: () => void;
  } = $props();

  const p = $derived(summaryParts(s, when, opts));
  /* The 'none' parts: an optional message before "Tide at …", then two key/value pairs, then the buttons. */
  const tideAt = $derived(s.kind === 'none' ? p.findIndex(x => x.startsWith('Tide at ')) : -1);
  const tone = $derived(s.kind === 'best' ? 'ok' : s.kind === 'unsafe' ? 'bad' : 'none');
</script>

{#if manual}
  <div class="note-box manual">
    <p><strong>Using your own conditions.</strong> Every spot is rated from the values you entered by hand.</p>
    <button type="button" class="ghost" onclick={onforecast}>{hasLive ? 'Use the forecast again' : 'Load the forecast'}</button>
  </div>
{/if}
{#if warning}
  <p class="note-box warnbanner"><strong>IPMA warning in force:</strong> {warning}</p>
{/if}
{#if note}
  <p class="warnnote">{note}</p>
{/if}

<section class="verdict {tone}" aria-labelledby="h-verdict">
  <div class="sum">
    {#if s.kind === 'best'}
      <p class="eyebrow">{p[0]}</p><h3 id="h-verdict">{p[1]}<Badge level={s.level} /></h3><p class="msg">{p[3]}</p><ul
        ><li><span class="k">{p[4]}</span>{p[5]}<b>{p[6]}</b>{p[7]}</li><li><span class="k">{p[8]}</span>{p[9]}</li>{#if s.chosen}<li
        ><span class="k">{p[10]}</span>{p[11]}</li>{/if}</ul>{#if !s.isChosen}<div class="actions"
        ><button type="button" class="ghost" onclick={() => onshow(s.spot.id)}>{p[p.length - 1]}</button></div>{/if}
    {:else if s.kind === 'unsafe'}
      <p class="eyebrow">{p[0]}</p><h3 id="h-verdict">{p[1]}</h3><p>{p[2]}</p><p class="msg">{p[3]}</p>
    {:else}
      <p class="eyebrow">{p[0]}</p><h3 id="h-verdict">{p[1]}</h3>{#if tideAt === 3}<p class="msg">{p[2]}</p>{/if}<ul
        ><li><span class="k">{p[tideAt]}</span>{p[tideAt + 1]}</li><li><span class="k">{p[tideAt + 2]}</span>{p[tideAt + 3]}</li></ul
      >{#if p.length > tideAt + 4}<div class="actions"
        >{#each p.slice(tideAt + 4) as b (b)}<button type="button" class="ghost"
          onclick={b === 'Try the forecast again' ? onretry : onmanual}>{b}</button>{/each}</div>{/if}
    {/if}
  </div>
</section>

<style>
  .verdict {
    padding: 16px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface);
    box-shadow: inset 4px 0 0 var(--accent);
  }
  .verdict.bad { box-shadow: inset 4px 0 0 var(--bad); }
  .verdict.none { box-shadow: inset 4px 0 0 var(--muted); }
  .sum { display: flex; flex-direction: column; gap: 8px; }
  .eyebrow { margin: 0; font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--muted); font-weight: 600; }
  h3 { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; font-size: 32px; line-height: 1; overflow-wrap: anywhere; }
  .none h3, .bad h3 { font-size: 30px; line-height: 1.05; }
  h3 :global(.badge) { font-size: 14px; padding: 2px 12px; }
  p { margin: 0; }
  .msg { color: var(--muted); }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
  .k { color: var(--muted); }
  .actions { display: flex; flex-wrap: wrap; gap: 8px; }
  .ghost {
    min-height: 44px; padding: 0 16px; border-radius: 6px; border: 1px solid var(--accent); background: transparent;
    color: var(--accent); font: 600 14px var(--font-body); cursor: pointer;
  }
  .note-box {
    display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin: 0; padding: 10px 12px; border-radius: 10px;
    border: 1px solid var(--line); border-left: 4px solid var(--accent); background: var(--surface); font-size: 14px;
  }
  .note-box p { flex: 1 1 200px; }
  /* As loud as legacy's warning banner: the whole border and a tint in the Unsafe colour. */
  .warnbanner { display: block; border: 1px solid var(--bad); background: color-mix(in srgb, var(--bad) 12%, var(--surface)); }
  .warnbanner strong { color: var(--bad); }
  .warnnote { color: var(--muted); font-size: 13.5px; }
</style>
