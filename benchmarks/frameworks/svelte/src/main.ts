/**
 * @file main.ts
 * Svelte 5 benchmark runner entrypoint.
 */

import { mount } from 'svelte';
import App from './App.svelte';

const rootEl = document.getElementById('app');
if (rootEl) {
  mount(App, { target: rootEl });
}
