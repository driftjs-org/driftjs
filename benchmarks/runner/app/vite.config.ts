import { defineConfig } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      'driftjs-benchmark-core': path.resolve(__dirname, '../../core/src/index.ts'),
    },
  },
  server: {
    port: 5170,
    host: true,
  },
  preview: {
    port: 5170,
  },
});
