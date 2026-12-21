import { getScenarioDefinition } from 'driftjs-benchmark-core';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CLI_OPTIONS } from '../src/config.js';
import { BenchmarkReporter } from '../src/reporter.js';

describe('BenchmarkReporter', () => {
  it('records scenario iteration metrics and calculates summary stats', () => {
    const reporter = new BenchmarkReporter();
    const scenario = getScenarioDefinition('computed-diamond');

    const result = reporter.recordScenarioResult('drift', scenario, [
      { duration_ms: 10, glitch_count: 0, eval_count: 200 },
      { duration_ms: 12, glitch_count: 0, eval_count: 200 },
      { duration_ms: 11, glitch_count: 0, eval_count: 200 },
    ]);

    expect(result.framework).toBe('drift');
    expect(result.scenario).toBe('computed-diamond');
    expect(result.stats['duration_ms']).toBeDefined();
    expect(result.stats['duration_ms']!.mean).toBe(11);
    expect(result.stats['glitch_count']!.mean).toBe(0);
  });

  it('generates radar scorecards across frameworks', () => {
    const reporter = new BenchmarkReporter();
    const scenario = getScenarioDefinition('computed-diamond');

    reporter.recordScenarioResult('drift', scenario, [
      { duration_ms: 8, glitch_count: 0, eval_count: 200 },
    ]);

    const cards = reporter.generateScorecards(['drift', 'vanilla']);
    expect(cards.drift).toBeDefined();
    expect(cards.drift.compositeScore).toBeGreaterThan(0);
    expect(cards.drift.scores.computed_reactivity).toBeGreaterThan(0);
  });

  it('formats a feature-wise ASCII summary table', () => {
    const reporter = new BenchmarkReporter();
    const scenario = getScenarioDefinition('computed-diamond');

    reporter.recordScenarioResult('drift', scenario, [{ duration_ms: 5, glitch_count: 0, eval_count: 200 }]);
    const report = reporter.generateReport(DEFAULT_CLI_OPTIONS);
    const table = reporter.formatAsciiTable(report);

    expect(table).toContain('DRIFTJS FEATURE-WISE FRONTEND BENCHMARK SCORECARD');
    expect(table).toContain('Basic Reactivity');
    expect(table).toContain('drift');
  });
});
