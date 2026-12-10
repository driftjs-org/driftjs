/**
 * @file config.ts
 * Default framework port mappings, execution matrix, and configuration resolvers.
 */

import {
  BENCHMARK_CATEGORIES,
  FRAMEWORK_IDS,
  SCENARIO_DEFINITIONS,
  type BenchmarkCategory,
  type FrameworkId,
  type ScenarioDefinition,
  type ScenarioId,
} from 'driftjs-benchmark-core';
import type { FrameworkServerConfig, RunnerCliOptions } from './types.js';

export const DEFAULT_PORT_MAPPINGS: Readonly<Record<FrameworkId, number>> = {
  drift: 5173,
  vanilla: 5174,
  react: 5175,
  solid: 5176,
  svelte: 5177,
  vue: 5178,
} as const;

export function getFrameworkConfigs(
  portOverrides?: Partial<Record<FrameworkId, number>>,
  host = 'localhost'
): Map<FrameworkId, FrameworkServerConfig> {
  const configs = new Map<FrameworkId, FrameworkServerConfig>();

  for (const id of FRAMEWORK_IDS) {
    const port = portOverrides?.[id] ?? DEFAULT_PORT_MAPPINGS[id];
    configs.set(id, {
      framework: id,
      port,
      rootUrl: `http://${host}:${port}`,
    });
  }

  return configs;
}

export const DEFAULT_CLI_OPTIONS: RunnerCliOptions = {
  frameworks: FRAMEWORK_IDS,
  categories: BENCHMARK_CATEGORIES,
  scenarios: SCENARIO_DEFINITIONS.map((s) => s.id),
  headless: true,
  browser: 'chromium',
  portBase: 5170,
  outputFile: './benchmarks/results.json',
  verbose: false,
};

export function filterScenarios(
  categories: readonly BenchmarkCategory[],
  explicitScenarios?: readonly ScenarioId[]
): readonly ScenarioDefinition[] {
  const categorySet = new Set(categories);

  return SCENARIO_DEFINITIONS.filter((def) => {
    if (explicitScenarios && explicitScenarios.length > 0) {
      return explicitScenarios.includes(def.id);
    }
    return categorySet.has(def.category);
  });
}
