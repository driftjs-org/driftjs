/**
 * @file reporter.ts
 * Multi-dimensional metric aggregator, radar scorecard generator, and report serializer.
 */

import {
  BENCHMARK_CATEGORIES,
  CATEGORY_LABELS,
  SCENARIO_DEFINITIONS,
  SCENARIO_MAP,
  calculateStats,
  normalizeMetricScore,
  type BenchmarkCategory,
  type BenchmarkRunResult,
  type FrameworkId,
  type RadarScorecard,
  type ScenarioDefinition,
} from 'driftjs-benchmark-core';
import type { BenchmarkSuiteReport, IterationMetrics, RunnerCliOptions } from './types.js';

export class BenchmarkReporter {
  private rawResults: BenchmarkRunResult[] = [];

  recordScenarioResult(
    framework: FrameworkId,
    scenario: ScenarioDefinition,
    iterations: readonly IterationMetrics[]
  ): BenchmarkRunResult {
    const rawMetrics: Record<string, number[]> = {};

    for (const metricDef of scenario.metrics) {
      rawMetrics[metricDef.key] = iterations.map((it) => it[metricDef.key] ?? 0);
    }

    const stats: Record<string, ReturnType<typeof calculateStats>> = {};
    for (const [key, values] of Object.entries(rawMetrics)) {
      stats[key] = calculateStats(values);
    }

    const result: BenchmarkRunResult = {
      framework,
      scenario: scenario.id,
      timestamp: Date.now(),
      passed: true,
      rawMetrics,
      stats,
    };

    this.rawResults.push(result);
    return result;
  }

  generateScorecards(frameworks: readonly FrameworkId[]): Record<FrameworkId, RadarScorecard> {
    const scorecards: Partial<Record<FrameworkId, RadarScorecard>> = {};

    const scenarioScores = new Map<string, Map<FrameworkId, number>>();
    const scenariosMap = new Map<string, BenchmarkRunResult[]>();

    for (const res of this.rawResults) {
      const list = scenariosMap.get(res.scenario) ?? [];
      list.push(res);
      scenariosMap.set(res.scenario, list);
    }

    for (const [scenarioId, resList] of scenariosMap.entries()) {
      const def = SCENARIO_MAP.get(scenarioId as ScenarioDefinition['id']);
      const metricKey = def?.primaryMetricKey ?? 'duration_ms';
      const primaryDef = def?.metrics.find((m) => m.key === metricKey) ?? def?.metrics[0];
      const lowerIsBetter = primaryDef?.lowerIsBetter ?? true;

      const fwValues = new Map<FrameworkId, number>();
      for (const res of resList) {
        const stat = res.stats[metricKey] ?? Object.values(res.stats)[0];
        if (stat && stat.mean !== undefined) {
          fwValues.set(res.framework, stat.mean);
        }
      }

      if (fwValues.size > 0) {
        const values = Array.from(fwValues.values());
        const bestVal = lowerIsBetter ? Math.min(...values) : Math.max(...values);
        const worstVal = lowerIsBetter ? Math.max(...values) : Math.min(...values);

        const scoreMap = new Map<FrameworkId, number>();
        for (const [fw, val] of fwValues.entries()) {
          const score = normalizeMetricScore(val, bestVal, worstVal, lowerIsBetter);
          scoreMap.set(fw, score);
        }
        scenarioScores.set(scenarioId, scoreMap);
      }
    }

    for (const fw of frameworks) {
      const categoryScores = {} as Record<BenchmarkCategory, number>;
      for (const cat of BENCHMARK_CATEGORIES) {
        categoryScores[cat] = 0;
      }

      const measuredCategories: BenchmarkCategory[] = [];

      for (const cat of BENCHMARK_CATEGORIES) {
        const catScenarios = SCENARIO_DEFINITIONS.filter((s) => s.category === cat);
        const scoresInCat: number[] = [];

        for (const sc of catScenarios) {
          const scScore = scenarioScores.get(sc.id)?.get(fw);
          if (scScore !== undefined) {
            scoresInCat.push(scScore);
          }
        }

        if (scoresInCat.length > 0) {
          let sum = 0;
          for (const s of scoresInCat) sum += s;
          categoryScores[cat] = Math.round(sum / scoresInCat.length);
          measuredCategories.push(cat);
        }
      }

      let compositeScore = 0;
      if (measuredCategories.length > 0) {
        let total = 0;
        for (const cat of measuredCategories) {
          total += categoryScores[cat];
        }
        compositeScore = Math.round(total / measuredCategories.length);
      }

      scorecards[fw] = {
        framework: fw,
        scores: categoryScores,
        compositeScore,
      };
    }

    return scorecards as Record<FrameworkId, RadarScorecard>;
  }

  generateReport(cliOptions: RunnerCliOptions): BenchmarkSuiteReport {
    const scorecards = this.generateScorecards(cliOptions.frameworks);
    return {
      timestamp: Date.now(),
      cliOptions,
      results: this.rawResults,
      scorecards,
    };
  }

  formatAsciiTable(report: BenchmarkSuiteReport): string {
    const lines: string[] = [];
    lines.push('=============================================================================================================');
    lines.push('                        DRIFTJS FEATURE-WISE FRONTEND BENCHMARK SCORECARD                                   ');
    lines.push('=============================================================================================================');
    lines.push('');

    const headers = ['Framework', ...BENCHMARK_CATEGORIES.map((c) => CATEGORY_LABELS[c]), 'Composite'];
    const widths = headers.map((h, i) => (i === 0 ? 11 : Math.max(h.length, 9)));
    const pad = (val: string | number, w: number) => String(val).padEnd(w, ' ');

    lines.push(headers.map((h, i) => pad(h, widths[i]!)).join(' | '));
    lines.push(widths.map((w) => '-'.repeat(w)).join('-+-'));

    for (const [fw, card] of Object.entries(report.scorecards)) {
      const cells = [
        pad(fw, widths[0]!),
        ...BENCHMARK_CATEGORIES.map((cat, idx) => pad(card.scores[cat], widths[idx + 1]!)),
        pad(card.compositeScore, widths[widths.length - 1]!),
      ];
      lines.push(cells.join(' | '));
    }

    lines.push('=============================================================================================================');
    return lines.join('\n');
  }
}
