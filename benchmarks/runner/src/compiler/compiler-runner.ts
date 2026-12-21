/**
 * @file compiler-runner.ts
 * Real Node-side AOT compiler throughput, Vite cold build, and bundle scaling measurements.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile, compileToESM } from 'driftjs-compiler';
import { calculateStats, type FrameworkId } from 'driftjs-benchmark-core';
import { build as viteBuild } from 'vite';
import type { IterationMetrics } from '../types.js';
import { analyzeCodeScaling, type ComponentBundleSample } from './code-scaler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRAMEWORKS_ROOT = path.resolve(__dirname, '../../../frameworks');

const DRIFT_FIXTURES: readonly string[] = [
  // Small SFC: basic state + text interpolation + event
  `
<script>
  let count = state(0);
  function inc() { count++; }
</script>
<div class="counter">
  <span>{count}</span>
  <button onclick={inc}>+</button>
</div>
`,
  // Medium SFC: derive + effect + @if
  `
<script>
  let price = state(25);
  let qty = state(2);
  let total = derive(price * qty);
  let discount = derive(() => (total > 100 ? total * 0.1 : 0));
  effect(() => {
    void discount;
  });
  function add() { qty++; }
</script>
<section class="cart-line">
  <h3>Total: {total}</h3>
  @if (discount > 0) {
    <p class="promo">Discount: {discount}</p>
  } @else {
    <p class="std">Standard price</p>
  }
  <button onclick={add}>Add</button>
</section>
`,
  // Large SFC: @for keyed + @switch + @async + nested elements
  `
<script>
  let tab = state('all');
  let items = state([
    { id: 1, name: 'Alpha', active: true },
    { id: 2, name: 'Beta', active: false },
    { id: 3, name: 'Gamma', active: true }
  ]);
  let dataPromise = Promise.resolve('Ready');
  function setTab(next) { tab = next; }
</script>
<main class="dashboard">
  <nav>
    <button onclick={() => setTab('all')}>All</button>
    <button onclick={() => setTab('active')}>Active</button>
  </nav>
  @switch (tab) {
    @case ('all') {
      <ul>
        @for (item in items key item.id) {
          <li data-active={item.active}>{item.name}</li>
        }
      </ul>
    }
    @default {
      <p>Filtered view</p>
    }
  }
  @async (dataPromise as msg) {
    <span class="async-ok">{msg}</span>
  } @fallback {
    <span class="async-wait">Loading</span>
  } @catch (err) {
    <span class="async-err">{err}</span>
  }
</main>
`,
];

export async function runAotCompilerBenchmark(options?: {
  iterations?: number;
  warmup?: number;
}): Promise<IterationMetrics> {
  const iterations = options?.iterations ?? 20;
  const warmup = options?.warmup ?? 5;

  for (let w = 0; w < warmup; w++) {
    for (let i = 0; i < DRIFT_FIXTURES.length; i++) {
      const src = DRIFT_FIXTURES[i]!;
      compile(src);
      compileToESM(src, { filename: `fixture-${i}.drift`, sourceMap: false });
    }
  }

  const perFixtureMs: number[] = [];
  let totalBytes = 0;
  let count = 0;

  for (let it = 0; it < iterations; it++) {
    for (let i = 0; i < DRIFT_FIXTURES.length; i++) {
      const src = DRIFT_FIXTURES[i]!;
      const t0 = performance.now();
      const mod = compile(src);
      const esm = compileToESM(src, { filename: `fixture-${i}.drift`, sourceMap: false });
      const t1 = performance.now();

      perFixtureMs.push(t1 - t0);
      totalBytes += Buffer.byteLength(esm.code, 'utf8') + mod.bytecode.length * 4;
      count++;
    }
  }

  const stats = calculateStats(perFixtureMs);
  const opsPerSec = stats.mean > 0 ? Math.round((1000 / stats.mean) * 10) / 10 : 0;

  return {
    duration_ms: stats.mean,
    ops_per_sec: opsPerSec,
    bytecode_bytes: count > 0 ? Math.round(totalBytes / count) : 0,
  };
}

function collectJsAssets(assetsDir: string): { totalBytes: number; concatenatedCode: string } {
  if (!fs.existsSync(assetsDir)) {
    return { totalBytes: 0, concatenatedCode: '' };
  }
  const entries = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.js')).sort();
  let totalBytes = 0;
  const chunks: string[] = [];
  for (const file of entries) {
    const full = path.join(assetsDir, file);
    const content = fs.readFileSync(full, 'utf8');
    totalBytes += Buffer.byteLength(content, 'utf8');
    chunks.push(content);
  }
  return { totalBytes, concatenatedCode: chunks.join('\n') };
}

export async function runColdBuildBenchmark(framework: FrameworkId): Promise<IterationMetrics> {
  const fwDir = path.join(FRAMEWORKS_ROOT, framework);
  const configFile = path.join(fwDir, 'vite.config.ts');

  const t0 = performance.now();
  await viteBuild({
    configFile,
    root: fwDir,
    logLevel: 'silent',
    clearScreen: false,
  });
  const t1 = performance.now();

  const coldBuildSec = Math.round(((t1 - t0) / 1000) * 1000) / 1000;
  const { totalBytes } = collectJsAssets(path.join(fwDir, 'dist', 'assets'));
  const distJsKb = Math.round((totalBytes / 1024) * 100) / 100;

  return {
    duration_ms: Math.round((t1 - t0) * 100) / 100,
    cold_build_sec: coldBuildSec,
    dist_js_kb: distJsKb,
  };
}

function writeScalingFixture(framework: FrameworkId, targetDir: string, count: number): void {
  const srcDir = path.join(targetDir, 'src');
  fs.mkdirSync(srcDir, { recursive: true });

  const entryExt = framework === 'react' || framework === 'solid' ? 'tsx' : 'ts';
  fs.writeFileSync(
    path.join(targetDir, 'index.html'),
    `<!doctype html><html><body><div id="app"></div><script type="module" src="/src/main.${entryExt}"></script></body></html>\n`,
    'utf8'
  );

  if (framework === 'drift') {
    const imports: string[] = [];
    const mounts: string[] = [];
    for (let i = 0; i < count; i++) {
      fs.writeFileSync(
        path.join(srcDir, `Comp${i}.drift`),
        `<script>\n  let n = state(${i});\n  function inc() { n++; }\n</script>\n<div class="c-${i}"><span>{n}</span><button onclick={inc}>+</button></div>\n`,
        'utf8'
      );
      imports.push(`import Comp${i} from './Comp${i}.drift';`);
      mounts.push(`mount(Comp${i}, root);`);
    }
    fs.writeFileSync(
      path.join(srcDir, 'main.ts'),
      `import { mount } from 'driftjs-dom';\n${imports.join('\n')}\nconst root = document.getElementById('app')!;\n${mounts.join('\n')}\n`,
      'utf8'
    );
    return;
  }

  if (framework === 'vanilla') {
    const imports: string[] = [];
    const mounts: string[] = [];
    for (let i = 0; i < count; i++) {
      fs.writeFileSync(
        path.join(srcDir, `Comp${i}.ts`),
        `export function mountComp${i}(parent: HTMLElement) {\n  let n = ${i};\n  const el = document.createElement('div');\n  el.className = 'c-${i}';\n  const s = document.createElement('span');\n  s.textContent = String(n);\n  const b = document.createElement('button');\n  b.textContent = '+';\n  b.addEventListener('click', () => { n++; s.textContent = String(n); });\n  el.append(s, b);\n  parent.appendChild(el);\n}\n`,
        'utf8'
      );
      imports.push(`import { mountComp${i} } from './Comp${i}.js';`);
      mounts.push(`mountComp${i}(root);`);
    }
    fs.writeFileSync(
      path.join(srcDir, 'main.ts'),
      `${imports.join('\n')}\nconst root = document.getElementById('app')!;\n${mounts.join('\n')}\n`,
      'utf8'
    );
    return;
  }

  if (framework === 'react') {
    const imports: string[] = [];
    const tags: string[] = [];
    for (let i = 0; i < count; i++) {
      fs.writeFileSync(
        path.join(srcDir, `Comp${i}.tsx`),
        `import { useState } from 'react';\nexport function Comp${i}() {\n  const [n, setN] = useState(${i});\n  return <div className="c-${i}"><span>{n}</span><button onClick={() => setN((v) => v + 1)}>+</button></div>;\n}\n`,
        'utf8'
      );
      imports.push(`import { Comp${i} } from './Comp${i}';`);
      tags.push(`<Comp${i} />`);
    }
    fs.writeFileSync(
      path.join(srcDir, 'main.tsx'),
      `import { createRoot } from 'react-dom/client';\n${imports.join('\n')}\ncreateRoot(document.getElementById('app')!).render(<div>${tags.join('')}</div>);\n`,
      'utf8'
    );
    return;
  }

  if (framework === 'solid') {
    const imports: string[] = [];
    const tags: string[] = [];
    for (let i = 0; i < count; i++) {
      fs.writeFileSync(
        path.join(srcDir, `Comp${i}.tsx`),
        `/** @jsxImportSource solid-js */\nimport { createSignal } from 'solid-js';\nexport function Comp${i}() {\n  const [n, setN] = createSignal(${i});\n  return <div class="c-${i}"><span>{n()}</span><button onClick={() => setN((v) => v + 1)}>+</button></div>;\n}\n`,
        'utf8'
      );
      imports.push(`import { Comp${i} } from './Comp${i}';`);
      tags.push(`<Comp${i} />`);
    }
    fs.writeFileSync(
      path.join(srcDir, 'main.tsx'),
      `/** @jsxImportSource solid-js */\nimport { render } from 'solid-js/web';\n${imports.join('\n')}\nrender(() => <div>${tags.join('')}</div>, document.getElementById('app')!);\n`,
      'utf8'
    );
    return;
  }

  if (framework === 'svelte') {
    const imports: string[] = [];
    const tags: string[] = [];
    for (let i = 0; i < count; i++) {
      fs.writeFileSync(
        path.join(srcDir, `Comp${i}.svelte`),
        `<script>\n  let n = $state(${i});\n</script>\n<div class="c-${i}"><span>{n}</span><button onclick={() => n++}>+</button></div>\n`,
        'utf8'
      );
      imports.push(`import Comp${i} from './Comp${i}.svelte';`);
      tags.push(`<Comp${i} />`);
    }
    fs.writeFileSync(
      path.join(srcDir, 'App.svelte'),
      `<script>\n${imports.join('\n')}\n</script>\n<div>${tags.join('')}</div>\n`,
      'utf8'
    );
    fs.writeFileSync(
      path.join(srcDir, 'main.ts'),
      `import { mount } from 'svelte';\nimport App from './App.svelte';\nmount(App, { target: document.getElementById('app')! });\n`,
      'utf8'
    );
    return;
  }

  // Vue
  const imports: string[] = [];
  const tags: string[] = [];
  for (let i = 0; i < count; i++) {
    fs.writeFileSync(
      path.join(srcDir, `Comp${i}.vue`),
      `<script setup>\nimport { ref } from 'vue';\nconst n = ref(${i});\n</script>\n<template><div class="c-${i}"><span>{{ n }}</span><button @click="n++">+</button></div></template>\n`,
      'utf8'
    );
    imports.push(`import Comp${i} from './Comp${i}.vue';`);
    tags.push(`<Comp${i} />`);
  }
  fs.writeFileSync(
    path.join(srcDir, 'App.vue'),
    `<script setup>\n${imports.join('\n')}\n</script>\n<template><div>${tags.join('')}</div></template>\n`,
    'utf8'
  );
  fs.writeFileSync(
    path.join(srcDir, 'main.ts'),
    `import { createApp } from 'vue';\nimport App from './App.vue';\ncreateApp(App).mount('#app');\n`,
    'utf8'
  );
}

export async function runBundleScalingBenchmark(framework: FrameworkId): Promise<IterationMetrics> {
  const fwDir = path.join(FRAMEWORKS_ROOT, framework);
  const configFile = path.join(fwDir, 'vite.config.ts');
  const tmpRoot = path.join(fwDir, `.bench-scale-tmp-${Date.now()}`);
  const counts = [1, 25] as const;
  const samples: ComponentBundleSample[] = [];

  try {
    for (const count of counts) {
      const caseDir = path.join(tmpRoot, `c-${count}`);
      const outDir = path.join(caseDir, 'dist');
      writeScalingFixture(framework, caseDir, count);

      await viteBuild({
        configFile,
        root: caseDir,
        logLevel: 'silent',
        clearScreen: false,
        build: {
          outDir,
          emptyOutDir: true,
        },
      });

      const { concatenatedCode } = collectJsAssets(path.join(outDir, 'assets'));
      samples.push({
        componentCount: count,
        code: concatenatedCode,
      });
    }
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }

  return analyzeCodeScaling(samples);
}
