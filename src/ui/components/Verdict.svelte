<!-- The engine's summary when Home has no forecast to answer from (legacy renderSummary's 'none' case, the same words
     from summaryParts): no forecast or loading, the tide and the fish in season at the chosen spot, and Retry and
     "Enter conditions by hand". With a forecast the Headline answers instead. The IPMA warnings are app-wide (Warnings,
     in App and on the spot screen). Inside .sum, sibling tags touch on purpose: the text must join exactly as the legacy
     markup did. -->
<script lang="ts">
  import type { Summary } from '../../engine/forecast';
  import { summaryParts, type SummaryTextOpts } from '../../engine/text';
  import type { When } from '../../engine/types';

  let { s, when, opts, onretry, onmanual }: {
    s: Summary;
    when: When;
    opts: SummaryTextOpts;
    onretry: () => void;
    onmanual: () => void;
  } = $props();

  const p = $derived(summaryParts(s, when, opts));
  /* An optional message before "Tide at …", then two key/value pairs, then the buttons. */
  const tideAt = $derived(p.findIndex(x => x.startsWith('Tide at ')));
</script>

{#if s.kind === 'none'}
  <section class="verdict" aria-labelledby="h-verdict">
    <div class="sum">
      <p class="eyebrow">{p[0]}</p><h3 id="h-verdict">{p[1]}</h3>{#if tideAt === 3}<p class="msg">{p[2]}</p>{/if}<ul
        ><li><span class="k">{p[tideAt]}</span>{p[tideAt + 1]}</li><li><span class="k">{p[tideAt + 2]}</span>{p[tideAt + 3]}</li></ul
      >{#if p.length > tideAt + 4}<div class="actions"
        >{#each p.slice(tideAt + 4) as b (b)}<button type="button" class="ghost"
          onclick={b === 'Try the forecast again' ? onretry : onmanual}>{b}</button>{/each}</div>{/if}
    </div>
  </section>
{/if}

<style>
  .verdict {
    padding: 16px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface);
    box-shadow: inset 4px 0 0 var(--muted);
  }
  .sum { display: flex; flex-direction: column; gap: 8px; }
  .eyebrow { margin: 0; font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--muted); font-weight: 600; }
  h3 { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; font-size: 30px; line-height: 1.05; overflow-wrap: anywhere; }
  p { margin: 0; }
  .msg { color: var(--muted); }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
  .k { color: var(--muted); }
  .actions { display: flex; flex-wrap: wrap; gap: 8px; }
  .ghost {
    min-height: 44px; padding: 0 16px; border-radius: 6px; border: 1px solid var(--accent); background: transparent;
    color: var(--accent); font: 600 14px var(--font-body); cursor: pointer;
  }
</style>
