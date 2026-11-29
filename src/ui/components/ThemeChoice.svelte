<script lang="ts">
  import { app, setPrefs, type Theme } from '../store.svelte';

  const options: { value: Theme; label: string }[] = [
    { value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' },
  ];
</script>

<fieldset class="seg">
  <legend>Theme</legend>
  <div class="opts">
    {#each options as o (o.value)}
      <label>
        <input type="radio" name="theme" value={o.value} checked={app.theme === o.value} onchange={() => setPrefs({ theme: o.value })} />
        <span>{o.label}</span>
      </label>
    {/each}
  </div>
</fieldset>

<style>
  .seg { border: 0; margin: 0; padding: 0; }
  legend { font-weight: 600; margin-bottom: 6px; padding: 0; }
  .opts { display: inline-grid; grid-template-columns: repeat(3, minmax(0, 1fr)); border: 1px solid var(--line); border-radius: 999px; overflow: hidden; background: var(--bg); }
  label { position: relative; }
  input { position: absolute; inset: 0; opacity: 0; margin: 0; cursor: pointer; }
  span { display: flex; align-items: center; justify-content: center; min-height: 44px; padding: 0 16px; font-size: 14px; font-weight: 500; }
  input:checked + span { background: var(--accent); color: var(--accent-ink); }
  input:focus-visible + span { outline: 2px solid var(--accent); outline-offset: -4px; border-radius: 999px; }
</style>
