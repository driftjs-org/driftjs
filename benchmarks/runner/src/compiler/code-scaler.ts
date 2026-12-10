/**
 * @file code-scaler.ts
 * Ahead-Of-Time (AOT) bundle scaling slope and code density analysis engine.
 */

import { gzipSync } from 'node:zlib';
import type { IterationMetrics } from '../types.js';

export interface ComponentBundleSample {
  readonly componentCount: number;
  readonly code: string;
}

export function analyzeCodeScaling(
  samples: readonly ComponentBundleSample[]
): IterationMetrics {
  if (samples.length === 0) {
    return {
      duration_ms: 0,
      slope_kb_per_comp: 0,
      base_runtime_kb: 0,
      compressed_25_kb: 0,
    };
  }

  const sorted = [...samples].sort((a, b) => a.componentCount - b.componentCount);
  const first = sorted[0]!;
  const last = sorted[sorted.length - 1]!;

  const bytesToKB = (b: number) => Math.round((b / 1024) * 100) / 100;

  const firstKB = bytesToKB(Buffer.byteLength(first.code, 'utf8'));
  const lastKB = bytesToKB(Buffer.byteLength(last.code, 'utf8'));
  const countDelta = Math.max(1, last.componentCount - first.componentCount);

  const slope = Math.round(((lastKB - firstKB) / countDelta) * 1000) / 1000;
  const baseRuntime = Math.max(0, Math.round((firstKB - slope * first.componentCount) * 100) / 100);

  const lastGzip = gzipSync(Buffer.from(last.code, 'utf8'));
  const compressedLastKB = bytesToKB(lastGzip.byteLength);

  return {
    duration_ms: 0,
    slope_kb_per_comp: slope,
    base_runtime_kb: baseRuntime,
    compressed_25_kb: compressedLastKB,
  };
}
