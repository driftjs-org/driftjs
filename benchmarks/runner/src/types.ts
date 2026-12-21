/**
 * @file types.ts
 * Runner options, execution contexts, and framework server configurations.
 */

import type {
  BenchmarkCategory,
  BenchmarkRunResult,
  FrameworkId,
  RadarScorecard,
  ScenarioDefinition,
  ScenarioId,
} from 'driftjs-benchmark-core';

export interface FrameworkServerConfig {
  readonly framework: FrameworkId;
  readonly port: number;
  readonly rootUrl: string;
}

export interface RunnerCliOptions {
  readonly frameworks: readonly FrameworkId[];
  readonly categories: readonly BenchmarkCategory[];
  readonly scenarios: readonly ScenarioId[];
  readonly iterations?: number;
  readonly warmup?: number;
  readonly headless: boolean;
  readonly browser: 'chromium' | 'firefox' | 'webkit';
  readonly portBase: number;
  readonly outputFile?: string | undefined;
  readonly verbose?: boolean;
}

export interface IterationMetrics {
  readonly duration_ms: number;
  readonly [key: string]: number;
}

export interface ScenarioRunContext {
  readonly framework: FrameworkId;
  readonly scenario: ScenarioDefinition;
  readonly config: FrameworkServerConfig;
  readonly iteration: number;
  readonly isWarmup: boolean;
}

export interface BenchmarkSuiteReport {
  readonly timestamp: number;
  readonly cliOptions: RunnerCliOptions;
  readonly results: readonly BenchmarkRunResult[];
  readonly scorecards: Record<FrameworkId, RadarScorecard>;
}
