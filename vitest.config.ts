import { defineConfig } from 'vitest/config';
import { playwright } from '@vitest/browser-playwright';
import { vite } from './packages/unplugin/src/index.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      'driftjs-compiler': path.resolve(__dirname, 'packages/compiler/src/index.ts'),
      'driftjs-dom': path.resolve(__dirname, 'packages/dom/src/index.ts'),
      'driftjs-ssr': path.resolve(__dirname, 'packages/ssr/src/index.ts'),
      'driftjs-shared': path.resolve(__dirname, 'packages/utils/src/index.ts'),
      'driftjs-unplugin': path.resolve(__dirname, 'packages/unplugin/src/index.ts'),
      'driftjs-benchmark-core': path.resolve(__dirname, 'benchmarks/core/src/index.ts'),
      'driftjs-benchmark-runner': path.resolve(__dirname, 'benchmarks/runner/src/index.ts'),
    },
  },
  test: {
    fileParallelism: false,
    maxConcurrency: 1,
    projects: [
      {
        test: {
          name: 'compiler',
          include: ['packages/compiler/tests/**/*.test.ts'],
          exclude: ['packages/compiler/dist'],
          environment: 'node',
        },
      },
      {
        test: {
          name: 'utils',
          include: ['packages/utils/tests/**/*.test.ts'],
          exclude: ['packages/utils/dist'],
          environment: 'node',
        },
      },
      {
        test: {
          name: 'ssr',
          include: ['packages/ssr/tests/**/*.test.ts'],
          exclude: ['packages/ssr/dist'],
          environment: 'node',
          setupFiles: ['./packages/ssr/tests/setup.ts'],
        },
      },
      {
        test: {
          name: 'unplugin',
          include: ['packages/unplugin/tests/**/*.test.ts'],
          exclude: ['packages/unplugin/dist'],
          environment: 'node',
        },
      },
      {
        test: {
          name: 'cli',
          include: ['packages/cli/tests/**/*.test.ts'],
          exclude: ['packages/cli/dist'],
          environment: 'node',
        },
      },
      {
        test: {
          name: 'eslint-plugin',
          include: ['packages/eslint-plugin/tests/**/*.test.ts'],
          exclude: ['packages/eslint-plugin/dist'],
          environment: 'node',
        },
      },
      {
        test: {
          name: 'prettier-plugin',
          include: ['packages/prettier-plugin/tests/**/*.test.ts'],
          exclude: ['packages/prettier-plugin/dist'],
          environment: 'node',
        },
      },
      {
        test: {
          name: 'vscode-plugin',
          include: ['packages/vscode-plugin/tests/**/*.test.ts'],
          exclude: ['packages/vscode-plugin/dist'],
          environment: 'node',
        },
      },
      {
        plugins: [vite()],
        test: {
          name: 'dom',
          include: ['packages/dom/tests/**/*.test.ts'],
          exclude: ['packages/dom/dist'],
          setupFiles: ['./packages/dom/tests/setup.ts'],
          browser: {
            enabled: true,
            provider: playwright(),
            instances: [
              { browser: 'chromium' },
              { browser: 'firefox' },
              { browser: 'webkit' },
            ],
            headless: true,
          },
        },
      },
      {
        plugins: [vite()],
        test: {
          name: 'router',
          include: ['packages/router/tests/**/*.test.ts'],
          exclude: ['packages/router/dist'],
          setupFiles: ['./packages/dom/tests/setup.ts'],
          browser: {
            enabled: true,
            provider: playwright(),
            instances: [
              { browser: 'chromium' },
              { browser: 'firefox' },
              { browser: 'webkit' },
            ],
            headless: true,
          },
        },
      },
      {
        test: {
          name: 'ssg',
          include: ['packages/ssg/tests/**/*.test.ts'],
          exclude: ['packages/ssg/dist'],
          environment: 'node',
          setupFiles: ['./packages/ssr/tests/setup.ts'],
        },
      },
      {
        test: {
          name: 'devtools',
          include: ['devtool/tests/**/*.test.ts'],
          exclude: ['devtool/dist'],
          environment: 'node',
        },
      },
      {
        test: {
          name: 'benchmarks-core',
          include: ['benchmarks/core/tests/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        test: {
          name: 'benchmarks-runner',
          include: ['benchmarks/runner/tests/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        test: {
          name: 'benchmarks-frameworks',
          include: ['benchmarks/frameworks/*/tests/**/*.test.ts'],
          environment: 'node',
          setupFiles: ['./packages/ssr/tests/setup.ts'],
        },
      },
      {
        test: {
          name: 'fixtures',
          include: [
            'fixtures/compiler.test.ts',
            'fixtures/utils.test.ts',
            'fixtures/cli.test.ts',
            'fixtures/ssr.test.ts',
          ],
          environment: 'node',
          setupFiles: ['./packages/ssr/tests/setup.ts'],
        },
      },
      {
        plugins: [vite()],
        test: {
          name: 'fixtures-browser',
          include: [
            'fixtures/dom.test.ts',
            'fixtures/router.test.ts',
          ],
          setupFiles: ['./packages/dom/tests/setup.ts'],
          browser: {
            enabled: true,
            provider: playwright(),
            instances: [
              { browser: 'chromium' },
              { browser: 'firefox' },
              { browser: 'webkit' },
            ],
            headless: true,
          },
        },
      },
    ],
  },
});