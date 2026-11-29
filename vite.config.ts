import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';

export default defineConfig({
  base: './',
  plugins: [svelte()],
  build: {
    rollupOptions: { input: { app: 'app.html' } },
  },
  test: {
    include: ['tests/engine/**/*.test.ts'],
  },
});
