/**
 * @file fps-collector.ts
 * High-frequency animation frame timing, FPS stability, and jank detection engine.
 */

import type { Page } from 'playwright';

export interface FpsMeasurementResult {
  readonly fps: number;
  readonly jank_frames: number;
  readonly max_frame_time_ms: number;
  readonly mean_frame_time_ms: number;
}

export async function measureFrameRateAndJank(
  page: Page,
  observationWindowMs = 2000
): Promise<FpsMeasurementResult> {
  const result = await page.evaluate(async (duration) => {
    return new Promise<{
      fps: number;
      jank_frames: number;
      max_frame_time_ms: number;
      mean_frame_time_ms: number;
    }>((resolve) => {
      const frameTimes: number[] = [];
      let lastTime = performance.now();
      const startTime = lastTime;

      function onFrame(currentTime: number) {
        const delta = currentTime - lastTime;
        lastTime = currentTime;
        frameTimes.push(delta);

        if (currentTime - startTime < duration) {
          requestAnimationFrame(onFrame);
        } else {
          // Analyze frame deltas (drop first initialization frame)
          const validFrames = frameTimes.slice(1);
          if (validFrames.length === 0) {
            resolve({
              fps: 0,
              jank_frames: 0,
              max_frame_time_ms: 0,
              mean_frame_time_ms: 0,
            });
            return;
          }

          const totalTimeMs = currentTime - startTime;
          const fps = Math.round((validFrames.length / (totalTimeMs / 1000)) * 10) / 10;
          let maxFrame = 0;
          let sumFrame = 0;
          let jankCount = 0;

          for (const delta of validFrames) {
            sumFrame += delta;
            if (delta > maxFrame) maxFrame = delta;
            // Frame taking longer than 16.7ms + 5ms buffer
            if (delta > 21.6) {
              jankCount++;
            }
          }

          const meanFrame = sumFrame / validFrames.length;
          const round2 = (v: number) => Math.round(v * 100) / 100;

          resolve({
            fps,
            jank_frames: jankCount,
            max_frame_time_ms: round2(maxFrame),
            mean_frame_time_ms: round2(meanFrame),
          });
        }
      }

      requestAnimationFrame(onFrame);
    });
  }, observationWindowMs);

  return result;
}
