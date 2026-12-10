import { defineConfig } from 'vite';
import { vite as drift } from 'driftjs-unplugin';

export default defineConfig({
  plugins: [drift()],
  server: {
    port: 5173,
  },
  preview: {
    port: 5173,
  },
});
