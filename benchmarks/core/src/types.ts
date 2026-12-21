/**
 * @file types.ts
 * Core type definitions for the DriftJS Feature-Wise Benchmark Suite.
 */

export type FrameworkId =
  | 'drift'
  | 'vanilla'
  | 'react'
  | 'solid'
  | 'svelte'
  | 'vue';

export const FRAMEWORK_IDS: readonly FrameworkId[] = [
  'drift',
  'vanilla',
  'react',
  'solid',
  'svelte',
  'vue',
] as const;

export type BenchmarkCategory =
  | 'basic_reactivity'
  | 'computed_reactivity'
  | 'effects_lifecycle'
  | 'context_props'
  | 'control_flow'
  | 'ssr_hydration'
  | 'router_memory'
  | 'compiler_build';

export const BENCHMARK_CATEGORIES: readonly BenchmarkCategory[] = [
  'basic_reactivity',
  'computed_reactivity',
  'effects_lifecycle',
  'context_props',
  'control_flow',
  'ssr_hydration',
  'router_memory',
  'compiler_build',
] as const;

export const CATEGORY_LABELS: Readonly<Record<BenchmarkCategory, string>> = {
  basic_reactivity: 'Basic Reactivity',
  computed_reactivity: 'Computed Reactivity',
  effects_lifecycle: 'Effects & Lifecycle',
  context_props: 'Context & Props',
  control_flow: 'Control Flow & INP',
  ssr_hydration: 'SSR & Hydration',
  router_memory: 'Router & Memory',
  compiler_build: 'Compiler & Build',
} as const;

export type ScenarioExecutionMode = 'browser' | 'node-ssr' | 'node-compiler';

export type ScenarioId =
  // 1. Basic Reactivity
  | 'basic-text-patch'
  | 'basic-attr-patch'
  | 'basic-batching'
  | 'basic-object-mutation'
  // 2. Computed Reactivity
  | 'computed-diamond'
  | 'computed-deep-chain'
  | 'computed-memo-cache'
  // 3. Effects & Lifecycle
  | 'effect-sync-execution'
  | 'effect-mount-unmount-churn'
  // 4. Context & Props
  | 'context-deep-tree'
  | 'context-subtree-override'
  | 'props-children-projection'
  | 'comp-mount-instances'
  // 5. Control Flow & INP
  | 'flow-if-toggle'
  | 'flow-switch-branches'
  | 'flow-for-keyed-lis'
  | 'flow-async-blocks'
  | 'inp-live-filter'
  // 6. SSR & Hydration
  | 'ssr-render-string'
  | 'ssr-render-stream'
  | 'hydr-full-page'
  | 'hydr-selective-islands'
  // 7. Router & Memory
  | 'router-navigation'
  | 'mem-sustained-churn'
  // 8. Compiler & Build
  | 'compiler-aot-throughput'
  | 'compiler-bundle-scaling'
  | 'compiler-cold-build';

export type MetricUnit =
  | 'ms'
  | 'sec'
  | 'us'
  | 'mb'
  | 'kb'
  | 'bytes'
  | 'count'
  | 'fps'
  | 'req_per_sec'
  | 'ops_per_sec'
  | 'ratio'
  | 'percent';

export interface MetricDefinition {
  readonly key: string;
  readonly label: string;
  readonly unit: MetricUnit;
  readonly lowerIsBetter: boolean;
}

export interface ScenarioDefinition {
  readonly id: ScenarioId;
  readonly name: string;
  readonly category: BenchmarkCategory;
  readonly executionMode: ScenarioExecutionMode;
  readonly description: string;
  readonly route: string;
  readonly primaryMetricKey: string;
  readonly metrics: readonly MetricDefinition[];
  readonly defaultIterations: number;
  readonly defaultWarmup: number;
  /** Optional restrict list when a scenario tests a framework-exclusive capability. */
  readonly applicableFrameworks?: readonly FrameworkId[];
}

/**
 * Deterministic data structures used across benchmark scenarios.
 */
export interface TreeNode {
  readonly id: string;
  readonly name: string;
  readonly type: 'file' | 'folder';
  readonly size?: number;
  readonly children?: readonly TreeNode[];
  readonly isExpanded?: boolean;
}

export type FeedContentType = 'article' | 'video' | 'poll' | 'gallery';

export interface FeedItem {
  readonly id: string;
  readonly type: FeedContentType;
  readonly title: string;
  readonly author: string;
  readonly timestamp: number;
  readonly tags: readonly string[];
  readonly metrics: {
    readonly likes: number;
    readonly comments: number;
    readonly views: number;
  };
  readonly payload: Record<string, unknown>;
}

export interface ProductItem {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  readonly category: string;
  readonly price: number;
  readonly rating: number;
  readonly inStock: boolean;
  readonly tags: readonly string[];
  readonly description: string;
}

/**
 * Statistical analysis and result structures.
 */
export interface StatisticalSummary {
  readonly min: number;
  readonly max: number;
  readonly mean: number;
  readonly median: number;
  readonly trimmedMean: number;
  readonly p50: number;
  readonly p90: number;
  readonly p95: number;
  readonly p99: number;
  readonly stdDev: number;
  readonly variance: number;
  readonly samples: number;
}

export interface BenchmarkRunResult {
  readonly framework: FrameworkId;
  readonly scenario: ScenarioId;
  readonly timestamp: number;
  readonly passed: boolean;
  readonly error?: string;
  readonly rawMetrics: Record<string, readonly number[]>;
  readonly stats: Record<string, StatisticalSummary>;
}

export interface CategoryScore {
  readonly category: BenchmarkCategory;
  readonly score: number; // 0 - 100 normalized score
  readonly rawSummaries: Record<string, number>;
}

export interface RadarScorecard {
  readonly framework: FrameworkId;
  readonly scores: Record<BenchmarkCategory, number>;
  readonly compositeScore: number;
}
