/**
 * @file main.ts
 * Vue 3.5 benchmark runner entrypoint.
 */

import { createApp } from 'vue';
import App from './App.vue';

const rootEl = document.getElementById('app');
if (rootEl) {
  createApp(App).mount(rootEl);
}
