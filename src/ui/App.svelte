<script lang="ts">
  import { ANNOUNCE_ID, announce } from './a11y';
  import Banner from './components/Banner.svelte';
  import TabBar from './components/TabBar.svelte';
  import TopBar from './components/TopBar.svelte';
  import Warnings from './components/Warnings.svelte';
  import { route, tabOf } from './router.svelte';
  import About from './screens/About.svelte';
  import FishDetail from './screens/FishDetail.svelte';
  import FishList from './screens/FishList.svelte';
  import Home from './screens/Home.svelte';
  import Spot from './screens/Spot.svelte';
  import Week from './screens/Week.svelte';
  import { app } from './store.svelte';

  const panelTab = $derived(tabOf(route));

  $effect(() => { if (app.loadMsg) announce(app.loadMsg); });
</script>

<!-- The spot screen has its own header (approved mock): no app top bar there. -->
{#if route.name !== 'spot'}<TopBar />{/if}
{#if app.loadMsg}
  <Banner tone={app.loadFailed ? 'warn' : 'info'} ondismiss={() => { app.loadMsg = null; }}>{app.loadMsg}</Banner>
{/if}
<!-- The spot screen shows the warnings at the top of its own content. -->
{#if route.name !== 'spot'}<Warnings />{/if}
<main>
  <div id="panel" role="tabpanel" tabindex="-1"
    aria-labelledby={panelTab ? 'tab-' + panelTab : undefined}
    aria-label={panelTab ? undefined : route.name === 'about' ? 'About' : 'This week'}>
    {#if route.name === 'spot'}
      <Spot />
    {:else if route.name === 'fish' && route.id}
      <FishDetail />
    {:else if route.name === 'fish'}
      <FishList />
    {:else if route.name === 'week'}
      <Week />
    {:else if route.name === 'about'}
      <About />
    {:else}
      <Home />
    {/if}
  </div>
</main>
<TabBar />
<div id={ANNOUNCE_ID} class="sr-only" aria-live="polite"></div>

<style>
  /* overflow-x: clip keeps a screen sliding in from adding a sideways scroll, without making main a scroll container. */
  main {
    max-width: 880px; margin: 0 auto; overflow-x: clip;
    padding-bottom: calc(76px + env(safe-area-inset-bottom, 0px));
    padding-left: env(safe-area-inset-left, 0px); padding-right: env(safe-area-inset-right, 0px);
  }
  #panel:focus { outline: none; }
</style>
