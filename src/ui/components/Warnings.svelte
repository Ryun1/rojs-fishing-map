<!-- The IPMA warning banner and the warnings note (legacy #warnbanner and #warnnote), on every screen: under the global
     banner, or at the top of the spot screen's content (it has no top bar). Missing or old warnings are said, never
     assumed clear. -->
<script lang="ts">
  import { activeWarnings } from '../../engine/conditions';
  import { warnBanner, warnNote } from '../home';
  import { app } from '../store.svelte';

  /* `inline`: inside a padded screen (the spot screen), so no margins of its own. */
  let { inline = false }: { inline?: boolean } = $props();

  const warning = $derived(warnBanner(activeWarnings(app.warn, app.at)));
  const note = $derived(warnNote(app.warnAt, app.live));
</script>

{#if warning || note}
  <div class="warnings" class:inline>
    {#if warning}
      <p class="warnbanner"><strong>IPMA warning in force:</strong> {warning}</p>
    {/if}
    {#if note}
      <p class="warnnote">{note}</p>
    {/if}
  </div>
{/if}

<style>
  .warnings { display: flex; flex-direction: column; gap: 8px; margin: 12px 16px 0; }
  .warnings.inline { margin: 0; }
  p { margin: 0; }
  /* As loud as legacy's warning banner: the whole border and a tint in the Unsafe colour. */
  .warnbanner {
    padding: 10px 12px; border-radius: 10px; border: 1px solid var(--bad); border-left-width: 4px;
    background: color-mix(in srgb, var(--bad) 12%, var(--surface)); font-size: 14px;
  }
  .warnbanner strong { color: var(--bad); }
  .warnnote { color: var(--muted); font-size: 13.5px; }
</style>
