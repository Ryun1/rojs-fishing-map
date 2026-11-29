import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import './theme.css';
import { mount } from 'svelte';
import App from './App.svelte';
import { boot } from './store.svelte';

/* Restore saved data and apply the theme before the first paint of the app. */
boot();
const app = mount(App, { target: document.getElementById('app')! });

export default app;
