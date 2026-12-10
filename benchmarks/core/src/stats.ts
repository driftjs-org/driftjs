/**
 * @file stats.ts
 * Statistical aggregation, outlier trimming, and scorecard normalization algorithms.
 */

import type { StatisticalSummary } from './types.js';

/**
 * Calculates a comprehensive statistical summary from a series of metric samples.
 */
export function calculateStats(values: readonly number[]): StatisticalSummary {
  if (values.length === 0) {
    return {
      min: 0,
      max: 0,
      mean: 0,
      median: 0,
      trimmedMean: 0,
      p50: 0,
      p90: 0,
      p95: 0,
      p99: 0,
      stdDev: 0,
      variance: 0,
      samples: 0,
    };
  }

  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const min = sorted[0]!;
  const max = sorted[n - 1]!;

  // Mean
  let sum = 0;
  for (let i = 0; i < n; i++) {
    sum += sorted[i]!;
  }
  const mean = sum / n;

  // Median (p50)
  const median = percentileFromSorted(sorted, 50);
  const p90 = percentileFromSorted(sorted, 90);
  const p95 = percentileFromSorted(sorted, 95);
  const p99 = percentileFromSorted(sorted, 99);

  // Trimmed Mean (drops bottom 10% and top 10% when n >= 5)
  let trimmedMean = mean;
  if (n >= 5) {
    const trimCount = Math.floor(n * 0.1);
    let trimmedSum = 0;
    const effectiveCount = n - trimCount * 2;
    for (let i = trimCount; i < n - trimCount; i++) {
      trimmedSum += sorted[i]!;
    }
    trimmedMean = trimmedSum / effectiveCount;
  }

  // Variance & Standard Deviation
  let squaredDiffSum = 0;
  for (let i = 0; i < n; i++) {
    const diff = sorted[i]! - mean;
    squaredDiffSum += diff * diff;
  }
  const variance = n > 1 ? squaredDiffSum / (n - 1) : 0;
  const stdDev = Math.sqrt(variance);

  return {
    min: round(min),
    max: round(max),
    mean: round(mean),
    median: round(median),
    trimmedMean: round(trimmedMean),
    p50: round(median),
    p90: round(p90),
    p95: round(p95),
    p99: round(p99),
    stdDev: round(stdDev),
    variance: round(variance),
    samples: n,
  };
}

/**
 * Calculates a percentile value from an already sorted ascending array using linear interpolation.
 */
export function percentileFromSorted(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1 || p <= 0) return sorted[0]!;
  if (p >= 100) return sorted[sorted.length - 1]!;

  const rank = (p / 100) * (sorted.length - 1);
  const lowIndex = Math.floor(rank);
  const highIndex = Math.ceil(rank);
  const weight = rank - lowIndex;

  if (lowIndex === highIndex) {
    return sorted[lowIndex]!;
  }

  return sorted[lowIndex]! * (1 - weight) + sorted[highIndex]! * weight;
}

/**
 * Normalizes a metric value to a 0 - 100 benchmark score.
 * For `lowerIsBetter`: optimal is 100, worst is penalized proportionally.
 * For `higherIsBetter`: proportional to the ceiling.
 */
export function normalizeMetricScore(
  val: number,
  bestValue: number,
  worstValue: number,
  lowerIsBetter = true
): number {
  if (bestValue === worstValue) return 100;

  if (lowerIsBetter) {
    if (val <= bestValue) return 100;
    if (val >= worstValue) return 10;
    const ratio = (val - bestValue) / (worstValue - bestValue);
    return Math.max(10, Math.round((1 - ratio * 0.9) * 100));
  } else {
    if (val >= bestValue) return 100;
    if (val <= worstValue) return 10;
    const ratio = (val - worstValue) / (bestValue - worstValue);
    return Math.max(10, Math.round((0.1 + ratio * 0.9) * 100));
  }
}

function round(val: number, precision = 4): number {
  const factor = Math.pow(10, precision);
  return Math.round(val * factor) / factor;
}
