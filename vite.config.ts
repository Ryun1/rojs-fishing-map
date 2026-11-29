import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';

export default defineConfig({
  base: './',
  plugins: [svelte()],
  /* Under Vitest, compile runes for the client so $derived and $effect behave as in the browser. */
  resolve: process.env.VITEST ? { conditions: ['browser'] } : undefined,
  build: {
    rollupOptions: { input: { app: 'app.html' } },
  },
  test: {
    include: ['tests/engine/**/*.test.ts', 'tests/ui/**/*.test.ts'],
  },
});
