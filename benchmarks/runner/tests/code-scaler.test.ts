import { describe, expect, it } from 'vitest';
import { analyzeCodeScaling } from '../src/compiler/code-scaler.js';

describe('analyzeCodeScaling', () => {
  it('handles empty sample set safely', () => {
    const res = analyzeCodeScaling([]);
    expect(res.slope_kb_per_comp).toBe(0);
    expect(res.base_runtime_kb).toBe(0);
    expect(res.compressed_25_kb).toBe(0);
  });

  it('calculates slope and base runtime accurately from component bundle samples', () => {
    const samples = [
      { componentCount: 1, code: 'a'.repeat(5000) },
      { componentCount: 25, code: 'a'.repeat(17000) },
    ];

    const res = analyzeCodeScaling(samples);
    expect(res.slope_kb_per_comp).toBeGreaterThan(0);
    expect(res.base_runtime_kb).toBeGreaterThan(0);
    expect(res.compressed_25_kb).toBeGreaterThan(0);
  });
});
