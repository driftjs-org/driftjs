/**
 * @file cli.ts
 * Command-line interface argument parser for the benchmark runner.
 */

import {
  BENCHMARK_CATEGORIES,
  FRAMEWORK_IDS,
  type BenchmarkCategory,
  type FrameworkId,
  type ScenarioId,
} from 'driftjs-benchmark-core';
import { DEFAULT_CLI_OPTIONS } from './config.js';
import type { RunnerCliOptions } from './types.js';

export function parseCliArgs(args: readonly string[]): RunnerCliOptions {
  let frameworks: FrameworkId[] = [...DEFAULT_CLI_OPTIONS.frameworks];
  let categories: BenchmarkCategory[] = [...DEFAULT_CLI_OPTIONS.categories];
  let scenarios: ScenarioId[] = [...DEFAULT_CLI_OPTIONS.scenarios];
  let iterations: number | undefined = undefined;
  let warmup: number | undefined = undefined;
  let headless = DEFAULT_CLI_OPTIONS.headless;
  let browser: 'chromium' | 'firefox' | 'webkit' = DEFAULT_CLI_OPTIONS.browser;
  let portBase = DEFAULT_CLI_OPTIONS.portBase;
  let outputFile = DEFAULT_CLI_OPTIONS.outputFile;
  let verbose = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;

    if (arg.startsWith('--frameworks=')) {
      const val = arg.split('=')[1]!;
      frameworks = val.split(',').filter((f): f is FrameworkId => FRAMEWORK_IDS.includes(f as FrameworkId));
    } else if (arg.startsWith('--categories=')) {
      const val = arg.split('=')[1]!;
      categories = val.split(',').filter((c): c is BenchmarkCategory => BENCHMARK_CATEGORIES.includes(c as BenchmarkCategory));
    } else if (arg.startsWith('--scenarios=')) {
      const val = arg.split('=')[1]!;
      scenarios = val.split(',') as ScenarioId[];
    } else if (arg.startsWith('--iterations=')) {
      iterations = parseInt(arg.split('=')[1]!, 10);
    } else if (arg.startsWith('--warmup=')) {
      warmup = parseInt(arg.split('=')[1]!, 10);
    } else if (arg === '--headed' || arg === '--no-headless') {
      headless = false;
    } else if (arg.startsWith('--browser=')) {
      const b = arg.split('=')[1]!;
      if (b === 'chromium' || b === 'firefox' || b === 'webkit') {
        browser = b;
      }
    } else if (arg.startsWith('--port=')) {
      portBase = parseInt(arg.split('=')[1]!, 10);
    } else if (arg.startsWith('--output=')) {
      outputFile = arg.split('=')[1]!;
    } else if (arg === '--verbose' || arg === '-v') {
      verbose = true;
    }
  }

  return {
    frameworks,
    categories,
    scenarios,
    ...(iterations !== undefined ? { iterations } : {}),
    ...(warmup !== undefined ? { warmup } : {}),
    headless,
    browser,
    portBase,
    outputFile,
    ...(verbose ? { verbose: true } : {}),
  };
}
