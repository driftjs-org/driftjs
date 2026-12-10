import { describe, expect, it } from 'vitest';
import {
  calculateStats,
  normalizeMetricScore,
  percentileFromSorted,
} from '../src/stats.js';

describe('calculateStats', () => {
  it('handles empty input array safely', () => {
    const res = calculateStats([]);
    expect(res.samples).toBe(0);
    expect(res.mean).toBe(0);
    expect(res.median).toBe(0);
    expect(res.min).toBe(0);
    expect(res.max).toBe(0);
  });

  it('handles single sample correctly', () => {
    const res = calculateStats([42]);
    expect(res.samples).toBe(1);
    expect(res.min).toBe(42);
    expect(res.max).toBe(42);
    expect(res.mean).toBe(42);
    expect(res.median).toBe(42);
    expect(res.stdDev).toBe(0);
  });

  it('computes exact mean, median, min, and max for known numbers', () => {
    const samples = [10, 20, 30, 40, 50];
    const res = calculateStats(samples);

    expect(res.samples).toBe(5);
    expect(res.min).toBe(10);
    expect(res.max).toBe(50);
    expect(res.mean).toBe(30);
    expect(res.median).toBe(30);
    expect(res.p50).toBe(30);
  });

  it('computes trimmed mean to reject extreme outliers when n >= 5', () => {
    // 10 samples with 1 extreme outlier
    const samples = [10, 10, 10, 10, 10, 10, 10, 10, 10, 1000];
    const res = calculateStats(samples);

    expect(res.mean).toBe(109);
    // Trimmed mean should trim top 10% and bottom 10%, removing 1000 and one 10
    expect(res.trimmedMean).toBe(10);
  });

  it('calculates variance and standard deviation properly', () => {
    const samples = [2, 4, 4, 4, 5, 5, 7, 9];
    const res = calculateStats(samples);

    expect(res.mean).toBe(5);
    // Sample variance = sum((x - 5)^2) / 7 = 32 / 7 ≈ 4.5714
    expect(res.variance).toBeCloseTo(4.5714, 3);
    // Std dev = sqrt(4.5714) ≈ 2.1381
    expect(res.stdDev).toBeCloseTo(2.1381, 3);
  });
});

describe('percentileFromSorted', () => {
  it('interpolates percentiles accurately', () => {
    const sorted = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
    expect(percentileFromSorted(sorted, 0)).toBe(10);
    expect(percentileFromSorted(sorted, 50)).toBe(55);
    expect(percentileFromSorted(sorted, 100)).toBe(100);
  });
});

describe('normalizeMetricScore', () => {
  it('returns 100 when best and worst are equal', () => {
    expect(normalizeMetricScore(50, 50, 50, true)).toBe(100);
  });

  it('normalizes lower-is-better metrics (e.g. latency)', () => {
    // best = 10ms (score 100), worst = 100ms (score 10)
    expect(normalizeMetricScore(10, 10, 100, true)).toBe(100);
    expect(normalizeMetricScore(55, 10, 100, true)).toBe(55);
    expect(normalizeMetricScore(100, 10, 100, true)).toBe(10);
    expect(normalizeMetricScore(5, 10, 100, true)).toBe(100); // better than best
  });

  it('normalizes higher-is-better metrics (e.g. FPS or requests/sec)', () => {
    // best = 1000 rps (score 100), worst = 100 rps (score 10)
    expect(normalizeMetricScore(1000, 1000, 100, false)).toBe(100);
    expect(normalizeMetricScore(550, 1000, 100, false)).toBe(55);
    expect(normalizeMetricScore(100, 1000, 100, false)).toBe(10);
    expect(normalizeMetricScore(1200, 1000, 100, false)).toBe(100); // better than best
  });
});
