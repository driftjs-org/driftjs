/**
 * @file cli-runner.ts
 * CLI execution entrypoint running feature-wise benchmarks across browser, SSR, and compiler targets.
 */

import http from 'node:http';
import fs from 'node:fs';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser } from 'playwright';
import {
  isScenarioApplicableToFramework,
  type ScenarioDefinition,
} from 'driftjs-benchmark-core';
import { parseCliArgs } from './cli.js';
import {
  runAotCompilerBenchmark,
  runBundleScalingBenchmark,
  runColdBuildBenchmark,
} from './compiler/compiler-runner.js';
import { DEFAULT_PORT_MAPPINGS, filterScenarios, getFrameworkConfigs } from './config.js';
import { BenchmarkReporter } from './reporter.js';
import { runSsrBenchmark, runSsrStreamBenchmark } from './ssr/ssr-runner.js';
import { executeBrowserScenario } from './browser/trace-analyzer.js';
import type { IterationMetrics } from './types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function startStaticServer(distDir: string, port: number): Promise<{ server: http.Server | null; port: number }> {
  const mimeTypes: Record<string, string> = {
    '.html': 'text/html',
    '.js': 'application/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
  };

  const server = http.createServer((req, res) => {
    const cleanUrl = (req.url || '/').split('?')[0]!;
    let filePath = path.join(distDir, cleanUrl === '/' ? 'index.html' : cleanUrl);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(distDir, 'index.html');
    }
    const ext = path.extname(filePath);
    const contentType = mimeTypes[ext] || 'application/octet-stream';
    try {
      const content = fs.readFileSync(filePath);
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(content);
    } catch {
      res.writeHead(404);
      res.end('Not found');
    }
  });

  return new Promise((resolve) => {
    server.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'EADDRINUSE') {
        console.log(`  ℹ Port ${port} is in use (reusing existing server)`);
        resolve({ server: null, port });
      } else {
        console.warn(`  ⚠ Server error on port ${port}:`, err.message);
        resolve({ server: null, port });
      }
    });

    server.listen(port, () => {
      resolve({ server, port });
    });
  });
}

function formatPrimaryOutput(sc: ScenarioDefinition, metrics: IterationMetrics): string {
  const primaryDef = sc.metrics.find((m) => m.key === sc.primaryMetricKey) ?? sc.metrics[0];
  const val = metrics[sc.primaryMetricKey] ?? metrics.duration_ms ?? 0;
  return `${val.toFixed(2)} ${primaryDef?.unit ?? 'ms'}`;
}

async function main() {
  const cliOptions = parseCliArgs(process.argv.slice(2));
  const explicitScenarios = process.argv.some((a) => a.startsWith('--scenarios='))
    ? cliOptions.scenarios
    : undefined;
  const selectedScenarios = filterScenarios(cliOptions.categories, explicitScenarios);

  console.log('\n========================================================================');
  console.log('      STARTING FEATURE-WISE BENCHMARK EXECUTION ACROSS FRAMEWORKS       ');
  console.log('========================================================================\n');
  console.log(`  Frameworks : ${cliOptions.frameworks.join(', ')}`);
  console.log(`  Scenarios  : ${selectedScenarios.length} selected`);

  const reporter = new BenchmarkReporter();
  const activeServers: http.Server[] = [];
  let browser: Browser | null = null;

  const browserScenarios = selectedScenarios.filter((s) => s.executionMode === 'browser');
  const ssrScenarios = selectedScenarios.filter((s) => s.executionMode === 'node-ssr');
  const compilerScenarios = selectedScenarios.filter((s) => s.executionMode === 'node-compiler');

  try {
    // 1. Browser Scenarios
    if (browserScenarios.length > 0) {
      console.log('\n▶ [1/3] Starting framework servers & Playwright browser...');
      const fwConfigs = getFrameworkConfigs();

      for (const fw of cliOptions.frameworks) {
        const distDir = path.resolve(__dirname, `../../frameworks/${fw}/dist`);
        const port = DEFAULT_PORT_MAPPINGS[fw];
        if (fs.existsSync(distDir)) {
          const { server } = await startStaticServer(distDir, port);
          if (server) activeServers.push(server);
          console.log(`  ✓ ${fw.padEnd(10)} served on http://localhost:${port}`);
        } else {
          console.warn(`  ⚠ ${fw} dist folder missing at: ${distDir} (run framework build first)`);
        }
      }

      browser = await chromium.launch({ headless: cliOptions.headless });
      const page = await browser.newPage();
      await page.addInitScript(() => {
        (window as unknown as { __name?: (t: unknown) => unknown }).__name = (target: unknown) => target;
      });

      for (const sc of browserScenarios) {
        console.log(`\n  ▶ [${sc.category}] ${sc.name} (${sc.id})`);

        for (const fw of cliOptions.frameworks) {
          if (!isScenarioApplicableToFramework(sc, fw)) continue;
          const config = fwConfigs.get(fw);
          if (!config) continue;

          try {
            const warmupCount = cliOptions.warmup ?? Math.min(sc.defaultWarmup, 2);
            const runCount = Math.max(1, cliOptions.iterations ?? sc.defaultIterations);

            for (let w = 0; w < warmupCount; w++) {
              await executeBrowserScenario(page, sc, config);
            }

            const iterations: IterationMetrics[] = [];
            for (let it = 0; it < runCount; it++) {
              const m = await executeBrowserScenario(page, sc, config);
              iterations.push(m);
            }

            const recorded = reporter.recordScenarioResult(fw, sc, iterations);
            const meanVal = recorded.stats[sc.primaryMetricKey]?.mean ?? 0;
            const unit = sc.metrics.find((m) => m.key === sc.primaryMetricKey)?.unit ?? 'ms';
            console.log(`    ✓ ${fw.padEnd(10)} : ${meanVal.toFixed(2)} ${unit} (n=${runCount})`);
          } catch (err) {
            console.warn(`    ⚠ ${fw.padEnd(10)} failed:`, (err as Error).message);
          }
        }
      }

      await browser.close();
      browser = null;
    }

    // 2. Headless Node SSR Scenarios
    if (ssrScenarios.length > 0) {
      console.log('\n▶ [2/3] Running Headless Server-Side Rendering (SSR) Benchmarks...');
      for (const sc of ssrScenarios) {
        console.log(`\n  ▶ [${sc.category}] ${sc.name} (${sc.id})`);
        for (const fw of cliOptions.frameworks) {
          if (!isScenarioApplicableToFramework(sc, fw)) continue;
          try {
            const ssrModulePath = path.resolve(
              __dirname,
              `../../frameworks/${fw}/src/ssr-entry.${fw === 'react' ? 'tsx' : 'ts'}`
            );
            const mod = await import(ssrModulePath);

            if (sc.id === 'ssr-render-string' && typeof mod.renderToString === 'function') {
              const metrics = await runSsrBenchmark({
                renderFn: mod.renderToString,
                payload: { count: 50 },
                iterations: cliOptions.iterations ? cliOptions.iterations * 30 : 120,
                warmup: cliOptions.warmup ?? 15,
              });
              reporter.recordScenarioResult(fw, sc, [metrics]);
              console.log(`    ✓ ${fw.padEnd(10)} : ${formatPrimaryOutput(sc, metrics)} (${metrics.duration_ms.toFixed(3)} ms/render)`);
            } else if (sc.id === 'ssr-render-stream' && typeof mod.renderToStream === 'function') {
              const metrics = await runSsrStreamBenchmark({
                streamFn: mod.renderToStream,
                payload: { count: 50 },
                iterations: cliOptions.iterations ? cliOptions.iterations * 20 : 80,
                warmup: cliOptions.warmup ?? 10,
              });
              reporter.recordScenarioResult(fw, sc, [metrics]);
              console.log(`    ✓ ${fw.padEnd(10)} : TTFB ${formatPrimaryOutput(sc, metrics)} (complete ${metrics.stream_completion_ms?.toFixed(2)} ms)`);
            }
          } catch (err) {
            console.warn(`    ⚠ Could not benchmark ${sc.id} for ${fw}:`, (err as Error).message);
          }
        }
      }
    }

    // 3. Real Compiler & Build Scaling Scenarios
    if (compilerScenarios.length > 0) {
      console.log('\n▶ [3/3] Running Real Compiler & Vite Build Scaling Benchmarks...');
      for (const sc of compilerScenarios) {
        console.log(`\n  ▶ [${sc.category}] ${sc.name} (${sc.id})`);
        for (const fw of cliOptions.frameworks) {
          if (!isScenarioApplicableToFramework(sc, fw)) continue;
          try {
            let metrics: IterationMetrics;
            if (sc.id === 'compiler-aot-throughput') {
              metrics = await runAotCompilerBenchmark({
                iterations: cliOptions.iterations ? cliOptions.iterations * 5 : 20,
                warmup: cliOptions.warmup ?? 5,
              });
            } else if (sc.id === 'compiler-bundle-scaling') {
              metrics = await runBundleScalingBenchmark(fw);
            } else if (sc.id === 'compiler-cold-build') {
              metrics = await runColdBuildBenchmark(fw);
            } else {
              continue;
            }
            reporter.recordScenarioResult(fw, sc, [metrics]);
            console.log(`    ✓ ${fw.padEnd(10)} : ${formatPrimaryOutput(sc, metrics)}`);
          } catch (err) {
            console.warn(`    ⚠ Could not run ${sc.id} for ${fw}:`, (err as Error).message);
          }
        }
      }
    }
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
    for (const s of activeServers) {
      s.close();
    }
  }

  const report = reporter.generateReport(cliOptions);
  const asciiTable = reporter.formatAsciiTable(report);
  console.log('\n' + asciiTable + '\n');

  const serialized = JSON.stringify(report, null, 2);

  const dashboardPublicPath = path.resolve(__dirname, '../app/public/results.json');
  mkdirSync(path.dirname(dashboardPublicPath), { recursive: true });
  writeFileSync(dashboardPublicPath, serialized, 'utf8');
  console.log(`✓ Benchmark results serialized to: ${dashboardPublicPath}`);

  const distOutputPath = path.resolve(__dirname, '../app/dist/results.json');
  if (existsSync(path.dirname(distOutputPath))) {
    writeFileSync(distOutputPath, serialized, 'utf8');
    console.log(`✓ Benchmark results synced to: ${distOutputPath}`);
  }

  const outputPath = cliOptions.outputFile
    ? path.resolve(process.cwd(), cliOptions.outputFile)
    : path.resolve(__dirname, '../../results.json');
  mkdirSync(path.dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, serialized, 'utf8');
  console.log(`✓ Benchmark results written to: ${outputPath}`);
}

main().catch((err) => {
  console.error('Benchmark execution error:', err);
  process.exit(1);
});
