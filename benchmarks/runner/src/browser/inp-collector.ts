/**
 * @file inp-collector.ts
 * Real-world Interaction to Next Paint (INP) and keystroke latency measurement engine.
 */

import { BENCH_CSS_SELECTORS } from 'driftjs-benchmark-core';
import type { Page } from 'playwright';

export interface InpMeasurementResult {
  readonly inp_ms: number;
  readonly input_delay_ms: number;
  readonly processing_time_ms: number;
  readonly presentation_delay_ms: number;
  readonly dropped_frames: number;
}

export async function measureInteractionToNextPaint(
  page: Page,
  textToType = 'quantum reactive compiler drift'
): Promise<InpMeasurementResult> {
  // Inject the PerformanceObserver into the page context
  await page.evaluate(() => {
    (window as unknown as { __BENCH_EVENT_TIMINGS__: Array<{ duration: number; inputDelay: number; processingTime: number }> }).__BENCH_EVENT_TIMINGS__ = [];

    const observer = new PerformanceObserver((list) => {
      const entries = list.getEntries();
      for (const entry of entries) {
        if (entry.entryType === 'event') {
          const eventEntry = entry as unknown as {
            duration: number;
            startTime: number;
            processingStart: number;
            processingEnd: number;
          };
          const inputDelay = Math.max(0, eventEntry.processingStart - eventEntry.startTime);
          const processingTime = Math.max(0, eventEntry.processingEnd - eventEntry.processingStart);

          (window as unknown as { __BENCH_EVENT_TIMINGS__: Array<{ duration: number; inputDelay: number; processingTime: number }> }).__BENCH_EVENT_TIMINGS__.push({
            duration: eventEntry.duration,
            inputDelay,
            processingTime,
          });
        }
      }
    });

    try {
      observer.observe({ type: 'event', buffered: true, durationThreshold: 0 } as PerformanceObserverInit);
    } catch {
      // Fallback for older browsers
    }
  });

  const inputSelector = BENCH_CSS_SELECTORS.INPUT_FIELD;
  await page.waitForSelector(inputSelector);
  await page.focus(inputSelector);

  // Type characters with slight pacing (40ms keystroke interval simulating realistic typing)
  for (const char of textToType) {
    await page.keyboard.type(char, { delay: 40 });
  }

  // Allow next frame paint to settle
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

  // Extract timings from page
  const result = await page.evaluate(() => {
    const timings = (window as unknown as { __BENCH_EVENT_TIMINGS__?: Array<{ duration: number; inputDelay: number; processingTime: number }> }).__BENCH_EVENT_TIMINGS__ ?? [];

    if (timings.length === 0) {
      return {
        inp_ms: 0,
        input_delay_ms: 0,
        processing_time_ms: 0,
        presentation_delay_ms: 0,
        dropped_frames: 0,
      };
    }

    const durations = timings.map((t) => t.duration).sort((a, b) => a - b);
    const inputDelays = timings.map((t) => t.inputDelay).sort((a, b) => a - b);
    const processingTimes = timings.map((t) => t.processingTime).sort((a, b) => a - b);

    // p98 or worst duration
    const inp = durations[Math.floor(durations.length * 0.98)] ?? durations[durations.length - 1] ?? 0;
    const medianInputDelay = inputDelays[Math.floor(inputDelays.length / 2)] ?? 0;
    const medianProcessing = processingTimes[Math.floor(processingTimes.length / 2)] ?? 0;
    const presentationDelay = Math.max(0, inp - (medianInputDelay + medianProcessing));
    const droppedFrames = durations.filter((d) => d > 16.7).length;

    const round2 = (v: number) => Math.round(v * 100) / 100;

    return {
      inp_ms: round2(inp),
      input_delay_ms: round2(medianInputDelay),
      processing_time_ms: round2(medianProcessing),
      presentation_delay_ms: round2(presentationDelay),
      dropped_frames: droppedFrames,
    };
  });

  return result;
}
