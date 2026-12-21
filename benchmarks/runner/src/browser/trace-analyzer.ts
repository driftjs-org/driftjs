/**
 * @file trace-analyzer.ts
 * Main browser scenario executor, interaction dispatcher, and real telemetry harvester.
 */

import { BENCH_CSS_SELECTORS, type ScenarioDefinition } from 'driftjs-benchmark-core';
import type { Page } from 'playwright';
import type { FrameworkServerConfig, IterationMetrics } from '../types.js';
import { CDPSessionManager } from './cdp-session.js';
import { measureInteractionToNextPaint } from './inp-collector.js';

export async function executeBrowserScenario(
  page: Page,
  scenario: ScenarioDefinition,
  config: FrameworkServerConfig
): Promise<IterationMetrics> {
  const url = `${config.rootUrl}${scenario.route}`;
  await page.goto('about:blank');
  await page.goto(url, { waitUntil: 'domcontentloaded' });

  await page.waitForSelector(BENCH_CSS_SELECTORS.READY_CONTAINER, { timeout: 10000 });

  const cdp = await CDPSessionManager.create(page);
  await cdp.collectGarbage();
  const startSnapshot = await cdp.getSnapshot();

  // INP scenario driven by real keyboard typing & PerformanceObserver('event')
  if (scenario.id === 'inp-live-filter') {
    const inpRes = await measureInteractionToNextPaint(page);
    await cdp.detach();
    return {
      duration_ms: inpRes.inp_ms,
      inp_ms: inpRes.inp_ms,
      input_delay_ms: inpRes.input_delay_ms,
      dropped_frames: inpRes.dropped_frames,
    };
  }

  // Install real longtask PerformanceObserver in-page to measure Total Blocking Time (TBT)
  await page.evaluate(() => {
    const w = window as unknown as {
      __BENCH_TBT_MS__?: number;
      __BENCH_LONGTASK_OBSERVER__?: PerformanceObserver;
      __BENCH_METRICS__?: Record<string, number>;
      __BENCH_GLITCH_COUNT__?: number;
    };
    w.__BENCH_TBT_MS__ = 0;
    delete w.__BENCH_METRICS__;
    delete w.__BENCH_GLITCH_COUNT__;
    if (w.__BENCH_LONGTASK_OBSERVER__) {
      try {
        w.__BENCH_LONGTASK_OBSERVER__.disconnect();
      } catch {
        // Ignore disconnect failure
      }
    }
    try {
      const obs = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.duration > 50) {
            w.__BENCH_TBT_MS__ = (w.__BENCH_TBT_MS__ ?? 0) + (entry.duration - 50);
          }
        }
      });
      obs.observe({ type: 'longtask', buffered: false });
      w.__BENCH_LONGTASK_OBSERVER__ = obs;
    } catch {
      // Browser may not support longtask observer
    }
  });

  const triggerBtn = await page.waitForSelector(BENCH_CSS_SELECTORS.TRIGGER_BTN, { timeout: 5000 });

  const startTime = await page.evaluate(() => performance.now());
  await triggerBtn.click();
  await page.waitForSelector(BENCH_CSS_SELECTORS.DONE_CONTAINER, { timeout: 30000 });
  const endTime = await page.evaluate(() => performance.now());

  const durationMs = Math.round((endTime - startTime) * 100) / 100;

  // Memory / Router scenarios force real GC and inspect retained DOM & heap delta
  if (scenario.id === 'router-navigation' || scenario.id === 'mem-sustained-churn') {
    const gcStart = performance.now();
    await cdp.collectGarbage();
    const gcEnd = performance.now();
    const totalGcPauseMs = Math.round((gcEnd - gcStart) * 100) / 100;

    const endSnapshot = await cdp.getSnapshot();
    const detachedNodes = await cdp.countDetachedNodes(page);
    const heapGrowthMb = Math.max(
      0,
      Math.round((endSnapshot.jsHeapUsedSizeMB - startSnapshot.jsHeapUsedSizeMB) * 100) / 100
    );

    const telemetry = await page.evaluate(() => {
      const w = window as unknown as {
        __BENCH_METRICS__?: Record<string, number>;
        __BENCH_LONGTASK_OBSERVER__?: PerformanceObserver;
      };
      w.__BENCH_LONGTASK_OBSERVER__?.disconnect();
      return w.__BENCH_METRICS__ ?? {};
    });

    await cdp.detach();
    return {
      duration_ms: telemetry['duration_ms'] ?? durationMs,
      detached_nodes_count: telemetry['detached_nodes_count'] ?? detachedNodes,
      leaked_vms: telemetry['leaked_vms'] ?? 0,
      heap_growth_mb: heapGrowthMb,
      total_gc_pause_ms: totalGcPauseMs,
    };
  }

  const telemetry = await page.evaluate(() => {
    const w = window as unknown as {
      __BENCH_METRICS__?: Record<string, number>;
      __BENCH_GLITCH_COUNT__?: number;
      __BENCH_TBT_MS__?: number;
      __BENCH_LONGTASK_OBSERVER__?: PerformanceObserver;
    };
    w.__BENCH_LONGTASK_OBSERVER__?.disconnect();
    const metrics = w.__BENCH_METRICS__ ?? {};
    const tbtMs = Math.round((w.__BENCH_TBT_MS__ ?? 0) * 100) / 100;
    const out: Record<string, number> = {
      tbt_ms: tbtMs,
      ...metrics,
    };
    if (w.__BENCH_GLITCH_COUNT__ !== undefined && out['glitch_count'] === undefined) {
      out['glitch_count'] = w.__BENCH_GLITCH_COUNT__;
    }
    return out;
  });

  const endSnapshot = await cdp.getSnapshot();
  await cdp.detach();

  const heapUsedMb = Math.max(
    0,
    Math.round((endSnapshot.jsHeapUsedSizeMB - startSnapshot.jsHeapUsedSizeMB) * 100) / 100
  );

  const measuredDuration = telemetry['duration_ms'] ?? durationMs;

  return {
    ...telemetry,
    duration_ms: measuredDuration,
    heap_used_mb: telemetry['heap_used_mb'] ?? heapUsedMb,
    hydration_ms: telemetry['hydration_ms'] ?? measuredDuration,
  };
}
