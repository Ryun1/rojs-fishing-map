import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';

/* Everything is relative (base './', scope './', start_url './index.html') and routes are hash-based, so the build works from
   any path, including GitHub Pages' /rojs-fishing-map/. */
export default defineConfig({
  base: './',
  plugins: [
    svelte(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script',
      /* The legacy app registered ./sw.js; keeping the name makes the new worker an update of that registration. */
      filename: 'sw.js',
      scope: './',
      /* The icons are already matched by globPatterns; the plugin adds the manifest itself. */
      includeManifestIcons: false,
      manifest: {
        /* No id, as in the legacy manifest: the identity is then the resolved start_url, ./index.html, the same as the
           legacy app's, so installed copies stay the same app. index.html is precached and is the navigate fallback. */
        name: 'Pico Fishing Forecast',
        short_name: 'Pico Fish',
        start_url: './index.html',
        scope: './',
        display: 'standalone',
        background_color: '#0C181E',
        theme_color: '#0A6C7E',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,jpg,woff2,json}'],
        navigateFallback: 'index.html',
        /* autoUpdate: a new worker (including the first one, replacing the legacy sw.js) takes over at once. */
        skipWaiting: true,
        clientsClaim: true,
        /* The forecast and warnings must be fresh or fail; the app keeps its own saved copy. */
        runtimeCaching: [
          { urlPattern: ({ url }) => url.hostname.endsWith('open-meteo.com'), handler: 'NetworkOnly' },
          { urlPattern: ({ url }) => url.hostname.endsWith('ipma.pt'), handler: 'NetworkOnly' },
        ],
      },
    }),
  ],
  /* Under Vitest, compile runes for the client so $derived and $effect behave as in the browser. */
  resolve: process.env.VITEST ? { conditions: ['browser'] } : undefined,
  test: {
    include: ['tests/engine/**/*.test.ts', 'tests/ui/**/*.test.ts'],
  },
});
