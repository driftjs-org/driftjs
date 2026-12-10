import { describe, expect, it } from 'vitest';
import {
  BENCH_CSS_SELECTORS,
  SCENARIO_DEFINITIONS,
  getScenarioDefinition,
  isScenarioApplicableToFramework,
  validateScenarioContract,
} from '../src/contracts.js';
import { BENCHMARK_CATEGORIES } from '../src/types.js';

describe('Benchmark Contracts', () => {
  it('defines valid non-empty scenario definitions across all 8 feature categories', () => {
    expect(SCENARIO_DEFINITIONS.length).toBeGreaterThanOrEqual(24);

    const categories = new Set(SCENARIO_DEFINITIONS.map((s) => s.category));
    expect(categories.size).toBe(BENCHMARK_CATEGORIES.length);

    for (const def of SCENARIO_DEFINITIONS) {
      expect(def.id).toBeTruthy();
      expect(def.name).toBeTruthy();
      expect(def.route).toMatch(/^\/(\#\/|ssr\/|compiler\/)/);
      expect(['browser', 'node-ssr', 'node-compiler']).toContain(def.executionMode);
      expect(def.metrics.length).toBeGreaterThan(0);
      expect(def.metrics.some((m) => m.key === def.primaryMetricKey)).toBe(true);
      expect(def.defaultIterations).toBeGreaterThan(0);
    }
  });

  it('retrieves scenario definition by ID', () => {
    const def = getScenarioDefinition('computed-diamond');
    expect(def.id).toBe('computed-diamond');
    expect(def.category).toBe('computed_reactivity');
    expect(def.executionMode).toBe('browser');
  });

  it('checks framework applicability rules', () => {
    const aot = getScenarioDefinition('compiler-aot-throughput');
    expect(isScenarioApplicableToFramework(aot, 'drift')).toBe(true);
    expect(isScenarioApplicableToFramework(aot, 'react')).toBe(false);

    const basic = getScenarioDefinition('basic-text-patch');
    expect(isScenarioApplicableToFramework(basic, 'drift')).toBe(true);
    expect(isScenarioApplicableToFramework(basic, 'react')).toBe(true);
  });

  it('throws an error for unrecognized scenario IDs', () => {
    // @ts-expect-error Testing invalid ID
    expect(() => getScenarioDefinition('non-existent')).toThrow('Unknown scenario id');
  });

  it('validates compliant DOM elements against the scenario contract', () => {
    const validDom = {
      querySelector: (selector: string) => {
        if (
          selector === BENCH_CSS_SELECTORS.READY_CONTAINER ||
          selector === BENCH_CSS_SELECTORS.TRIGGER_BTN ||
          selector === BENCH_CSS_SELECTORS.OUTPUT_ELEM
        ) {
          return {};
        }
        return null;
      },
    };

    const res = validateScenarioContract(validDom);
    expect(res.valid).toBe(true);
    expect(res.missing).toHaveLength(0);
  });

  it('flags missing elements when contract is violated', () => {
    const brokenDom = {
      querySelector: (selector: string) => {
        if (selector === BENCH_CSS_SELECTORS.READY_CONTAINER) {
          return {};
        }
        return null;
      },
    };

    const res = validateScenarioContract(brokenDom);
    expect(res.valid).toBe(false);
    expect(res.missing.length).toBeGreaterThan(0);
  });
});
