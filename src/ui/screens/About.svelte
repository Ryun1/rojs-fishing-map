<!-- Placeholder with the theme choice; the what-if form and how-it-works come in a later task. -->
<script lang="ts">
  import ThemeChoice from '../components/ThemeChoice.svelte';
</script>

<section class="screen">
  <h2>About</h2>
  <ThemeChoice />
</section>

<style>
  .screen { padding: 16px; display: flex; flex-direction: column; gap: 16px; }
  h2 { font-size: 22px; }
</style>
