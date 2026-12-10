/**
 * @file contracts.ts
 * Standardized DOM selectors, telemetry attributes, and feature-wise scenario registry contracts.
 */

import type { FrameworkId, ScenarioDefinition, ScenarioId } from './types.js';

export const BENCH_SELECTORS = {
  STATUS_ATTR: 'data-bench-status',
  ACTION_ATTR: 'data-bench-action',
  ROLE_ATTR: 'data-bench-role',
  VALUE_ATTR: 'data-bench-value',
  TEST_ID_ATTR: 'data-testid',

  STATUS_READY: 'ready',
  STATUS_RUNNING: 'running',
  STATUS_DONE: 'done',
  STATUS_ERROR: 'error',

  ACTION_TRIGGER: 'trigger',
  ACTION_INPUT: 'input',
  ACTION_RESET: 'reset',
  ACTION_TOGGLE: 'toggle',

  ROLE_OUTPUT: 'output',
  ROLE_METRIC: 'metric',
  ROLE_CONTAINER: 'container',
  ROLE_ITEM: 'item',
} as const;

export const BENCH_CSS_SELECTORS = {
  READY_CONTAINER: `[${BENCH_SELECTORS.STATUS_ATTR}="${BENCH_SELECTORS.STATUS_READY}"]`,
  DONE_CONTAINER: `[${BENCH_SELECTORS.STATUS_ATTR}="${BENCH_SELECTORS.STATUS_DONE}"]`,
  ERROR_CONTAINER: `[${BENCH_SELECTORS.STATUS_ATTR}="${BENCH_SELECTORS.STATUS_ERROR}"]`,
  TRIGGER_BTN: `[${BENCH_SELECTORS.ACTION_ATTR}="${BENCH_SELECTORS.ACTION_TRIGGER}"]`,
  INPUT_FIELD: `[${BENCH_SELECTORS.ACTION_ATTR}="${BENCH_SELECTORS.ACTION_INPUT}"]`,
  OUTPUT_ELEM: `[${BENCH_SELECTORS.ROLE_ATTR}="${BENCH_SELECTORS.ROLE_OUTPUT}"]`,
  CONTAINER_ELEM: `[${BENCH_SELECTORS.ROLE_ATTR}="${BENCH_SELECTORS.ROLE_CONTAINER}"]`,
  RESET_BTN: `[${BENCH_SELECTORS.ACTION_ATTR}="${BENCH_SELECTORS.ACTION_RESET}"]`,
} as const;

export const SCENARIO_DEFINITIONS: readonly ScenarioDefinition[] = [
  // 1. Basic Reactivity
  {
    id: 'basic-text-patch',
    name: 'In-Place Text Interpolation',
    category: 'basic_reactivity',
    executionMode: 'browser',
    description:
      '500 reactive text binding updates across a live DOM subtree, verifying zero TextNode recreation and update settle latency.',
    route: '/#/basic-text-patch',
    primaryMetricKey: 'duration_ms',
    defaultIterations: 5,
    defaultWarmup: 2,
    metrics: [
      { key: 'duration_ms', label: 'Update Duration', unit: 'ms', lowerIsBetter: true },
      { key: 'recreated_nodes', label: 'Recreated Text Nodes', unit: 'count', lowerIsBetter: true },
    ],
  },
  {
    id: 'basic-attr-patch',
    name: 'Reactive Attribute & Style Patching',
    category: 'basic_reactivity',
    executionMode: 'browser',
    description:
      'Patches dynamic class, style, and data attributes across 500 elements over 20 reactive state cycles without recreating elements.',
    route: '/#/basic-attr-patch',
    primaryMetricKey: 'duration_ms',
    defaultIterations: 5,
    defaultWarmup: 2,
    metrics: [
      { key: 'duration_ms', label: 'Patch Duration', unit: 'ms', lowerIsBetter: true },
      { key: 'recreated_nodes', label: 'Recreated Elements', unit: 'count', lowerIsBetter: true },
    ],
  },
  {
    id: 'basic-batching',
    name: 'Microtask Batching Under Burst',
    category: 'basic_reactivity',
    executionMode: 'browser',
    description:
      'Synchronous burst of 500 state mutations coalesced into a single microtask DOM commit pass, verified with MutationObserver.',
    route: '/#/basic-batching',
    primaryMetricKey: 'duration_ms',
    defaultIterations: 5,
    defaultWarmup: 2,
    metrics: [
      { key: 'duration_ms', label: 'Batch Settle Time', unit: 'ms', lowerIsBetter: true },
      { key: 'dom_mutations', label: 'Observed DOM Mutations', unit: 'count', lowerIsBetter: true },
    ],
  },
  {
    id: 'basic-object-mutation',
    name: 'Object Member & Dirty-Check Skip',
    category: 'basic_reactivity',
    executionMode: 'browser',
    description:
      '500 nested member mutations plus 500 identical-value assignments measuring Object.is no-op short-circuiting.',
    route: '/#/basic-object-mutation',
    primaryMetricKey: 'duration_ms',
    defaultIterations: 5,
    defaultWarmup: 2,
    metrics: [
      { key: 'duration_ms', label: 'Execution Duration', unit: 'ms', lowerIsBetter: true },
      { key: 'redundant_commits', label: 'Redundant DOM Commits', unit: 'count', lowerIsBetter: true },
    ],
  },

  // 2. Computed Reactivity
  {
    id: 'computed-diamond',
    name: 'Diamond Dependency DAG',
    category: 'computed_reactivity',
    executionMode: 'browser',
    description:
      '1 root signal fanning through 100 intermediate computed nodes into 1 leaf consumer over 200 updates. Validates glitch freedom.',
    route: '/#/computed-diamond',
    primaryMetricKey: 'duration_ms',
    defaultIterations: 5,
    defaultWarmup: 2,
    metrics: [
      { key: 'duration_ms', label: 'Propagation Duration', unit: 'ms', lowerIsBetter: true },
      { key: 'glitch_count', label: 'Glitch Evaluations', unit: 'count', lowerIsBetter: true },
      { key: 'eval_count', label: 'Leaf Evaluations', unit: 'count', lowerIsBetter: true },
    ],
  },
  {
    id: 'computed-deep-chain',
    name: 'Deep Derived Cascade (200 Levels)',
    category: 'computed_reactivity',
    executionMode: 'browser',
    description:
      '200 sequentially chained derived/computed nodes propagated across 100 root mutations.',
    route: '/#/computed-deep-chain',
    primaryMetricKey: 'duration_ms',
    defaultIterations: 5,
    defaultWarmup: 2,
    metrics: [
      { key: 'duration_ms', label: 'Cascade Duration', unit: 'ms', lowerIsBetter: true },
      { key: 'eval_count', label: 'Total Node Evaluations', unit: 'count', lowerIsBetter: true },
    ],
  },
  {
    id: 'computed-memo-cache',
    name: 'Derived Memoization & Cache Hit',
    category: 'computed_reactivity',
    executionMode: 'browser',
    description:
      'Reads an expensive derived value multiple times while unrelated state mutates 200 times, measuring redundant re-evaluations.',
    route: '/#/computed-memo-cache',
    primaryMetricKey: 'duration_ms',
    defaultIterations: 5,
    defaultWarmup: 2,
    metrics: [
      { key: 'duration_ms', label: 'Execution Duration', unit: 'ms', lowerIsBetter: true },
      { key: 'redundant_evals', label: 'Redundant Recomputations', unit: 'count', lowerIsBetter: true },
    ],
  },

  // 3. Effects & Lifecycle
  {
    id: 'effect-sync-execution',
    name: 'Reactive Effect & Cleanup Sync',
    category: 'effects_lifecycle',
    executionMode: 'browser',
    description:
      'Executes 200 reactive state and derived mutations driving effect() subscriptions with cleanup teardowns between runs.',
    route: '/#/effect-sync-execution',
    primaryMetricKey: 'duration_ms',
    defaultIterations: 5,
    defaultWarmup: 2,
    metrics: [
      { key: 'duration_ms', label: 'Effect Settle Duration', unit: 'ms', lowerIsBetter: true },
      { key: 'cleanup_runs', label: 'Cleanup Invocations', unit: 'count', lowerIsBetter: false },
    ],
  },
  {
    id: 'effect-mount-unmount-churn',
    name: 'Mount/Unmount & Effect Teardown Churn',
    category: 'effects_lifecycle',
    executionMode: 'browser',
    description:
      '60 mount/unmount cycles of 25 child components registering effects, lifecycle hooks, and listeners. Verifies zero leaked VMs.',
    route: '/#/effect-mount-unmount-churn',
    primaryMetricKey: 'duration_ms',
    defaultIterations: 3,
    defaultWarmup: 1,
    metrics: [
      { key: 'duration_ms', label: 'Churn Duration', unit: 'ms', lowerIsBetter: true },
      { key: 'leaked_vms', label: 'Leaked Component Instances', unit: 'count', lowerIsBetter: true },
    ],
  },

  // 4. Context & Props
  {
    id: 'context-deep-tree',
    name: 'Deep Context API Traversal (50 Levels)',
    category: 'context_props',
    executionMode: 'browser',
    description:
      '50-level nested component tree providing Context at root and injecting solely at the depth-50 leaf across 100 updates.',
    route: '/#/context-deep-tree',
    primaryMetricKey: 'duration_ms',
    defaultIterations: 5,
    defaultWarmup: 2,
    metrics: [
      { key: 'duration_ms', label: 'Context Update Duration', unit: 'ms', lowerIsBetter: true },
      { key: 'intermediate_renders', label: 'Intermediate Re-renders', unit: 'count', lowerIsBetter: true },
    ],
  },
  {
    id: 'context-subtree-override',
    name: 'Context Override & Multi-Consumer Fanout',
    category: 'context_props',
    executionMode: 'browser',
    description:
      'Root context provider with mid-tree subtree override fanning out to 200 consumer component instances.',
    route: '/#/context-subtree-override',
    primaryMetricKey: 'duration_ms',
    defaultIterations: 5,
    defaultWarmup: 2,
    metrics: [
      { key: 'duration_ms', label: 'Fanout Render Duration', unit: 'ms', lowerIsBetter: true },
    ],
  },
  {
    id: 'props-children-projection',
    name: 'Props Contract & Children Projection',
    category: 'context_props',
    executionMode: 'browser',
    description:
      'Mounts and updates 200 custom card components passing validated props and projecting dynamic children content.',
    route: '/#/props-children-projection',
    primaryMetricKey: 'duration_ms',
    defaultIterations: 5,
    defaultWarmup: 2,
    metrics: [
      { key: 'duration_ms', label: 'Projection Render Duration', unit: 'ms', lowerIsBetter: true },
    ],
  },
  {
    id: 'comp-mount-instances',
    name: '1,000 Child Component Instances',
    category: 'context_props',
    executionMode: 'browser',
    description:
      'Mounts 1,000 discrete child component instances with local reactive state, props, and click handlers.',
    route: '/#/comp-mount-instances',
    primaryMetricKey: 'duration_ms',
    defaultIterations: 3,
    defaultWarmup: 1,
    metrics: [
      { key: 'duration_ms', label: 'Mount Duration', unit: 'ms', lowerIsBetter: true },
      { key: 'heap_used_mb', label: 'JS Heap Delta', unit: 'mb', lowerIsBetter: true },
    ],
  },

  // 5. Control Flow & INP
  {
    id: 'flow-if-toggle',
    name: 'Conditional @if / @else if / @else Ladder',
    category: 'control_flow',
    executionMode: 'browser',
    description:
      'Toggles 100 multi-branch conditional regions across 30 cycles while preserving comment anchor boundaries.',
    route: '/#/flow-if-toggle',
    primaryMetricKey: 'duration_ms',
    defaultIterations: 5,
    defaultWarmup: 2,
    metrics: [
      { key: 'duration_ms', label: 'Toggle Duration', unit: 'ms', lowerIsBetter: true },
    ],
  },
  {
    id: 'flow-switch-branches',
    name: 'Multi-Branch @switch Transitions',
    category: 'control_flow',
    executionMode: 'browser',
    description:
      '8-way switch directive cycling 80 times across distinct multi-node view templates.',
    route: '/#/flow-switch-branches',
    primaryMetricKey: 'duration_ms',
    defaultIterations: 5,
    defaultWarmup: 2,
    metrics: [
      { key: 'duration_ms', label: 'Switch Duration', unit: 'ms', lowerIsBetter: true },
    ],
  },
  {
    id: 'flow-for-keyed-lis',
    name: 'Keyed @for List & LIS Reconciliation',
    category: 'control_flow',
    executionMode: 'browser',
    description:
      'Mounts 1,000 keyed rows, patches rows, and performs deterministic LIS shuffle; measures created DOM nodes via MutationObserver.',
    route: '/#/flow-for-keyed-lis',
    primaryMetricKey: 'duration_ms',
    defaultIterations: 5,
    defaultWarmup: 2,
    metrics: [
      { key: 'duration_ms', label: 'Reconcile Duration', unit: 'ms', lowerIsBetter: true },
      { key: 'created_nodes', label: 'Created Nodes on Reorder', unit: 'count', lowerIsBetter: true },
    ],
  },
  {
    id: 'flow-async-blocks',
    name: 'Async @async / @fallback / @catch Resolution',
    category: 'control_flow',
    executionMode: 'browser',
    description:
      '50 concurrent async boundary blocks transitioning from fallback skeleton to resolved content and catch error recovery.',
    route: '/#/flow-async-blocks',
    primaryMetricKey: 'duration_ms',
    defaultIterations: 5,
    defaultWarmup: 1,
    metrics: [
      { key: 'duration_ms', label: 'Async Settle Duration', unit: 'ms', lowerIsBetter: true },
    ],
  },
  {
    id: 'inp-live-filter',
    name: 'Keystroke INP Under Keyed List Filtering',
    category: 'control_flow',
    executionMode: 'browser',
    description:
      'Measures real Interaction to Next Paint (INP) via PerformanceObserver while typing and filtering a 2,000-entry dictionary.',
    route: '/#/inp-live-filter',
    primaryMetricKey: 'inp_ms',
    defaultIterations: 3,
    defaultWarmup: 1,
    metrics: [
      { key: 'inp_ms', label: 'Interaction to Next Paint', unit: 'ms', lowerIsBetter: true },
      { key: 'input_delay_ms', label: 'Input Delay', unit: 'ms', lowerIsBetter: true },
      { key: 'dropped_frames', label: 'Dropped Frames (>16.7ms)', unit: 'count', lowerIsBetter: true },
    ],
  },

  // 6. SSR & Hydration
  {
    id: 'ssr-render-string',
    name: 'SSR renderToString Throughput',
    category: 'ssr_hydration',
    executionMode: 'node-ssr',
    description:
      'Headless server-side string rendering of a multi-feature catalogue page (state, derived, context, conditionals, keyed loop).',
    route: '/ssr/render-string',
    primaryMetricKey: 'req_per_sec',
    defaultIterations: 1,
    defaultWarmup: 0,
    metrics: [
      { key: 'req_per_sec', label: 'Throughput', unit: 'req_per_sec', lowerIsBetter: false },
      { key: 'duration_ms', label: 'Mean Latency', unit: 'ms', lowerIsBetter: true },
      { key: 'p99_latency_ms', label: 'p99 Latency', unit: 'ms', lowerIsBetter: true },
      { key: 'payload_bytes', label: 'HTML Payload Size', unit: 'bytes', lowerIsBetter: true },
      { key: 'memory_rss_mb', label: 'RSS Delta', unit: 'mb', lowerIsBetter: true },
    ],
  },
  {
    id: 'ssr-render-stream',
    name: 'SSR renderToStream Delivery',
    category: 'ssr_hydration',
    executionMode: 'node-ssr',
    description:
      'Real streaming SSR measuring Time To First Byte (first chunk) and full stream completion across deferred async boundaries.',
    route: '/ssr/render-stream',
    primaryMetricKey: 'ttfb_ms',
    defaultIterations: 1,
    defaultWarmup: 0,
    metrics: [
      { key: 'ttfb_ms', label: 'Time To First Byte', unit: 'ms', lowerIsBetter: true },
      { key: 'stream_completion_ms', label: 'Stream Completion', unit: 'ms', lowerIsBetter: true },
      { key: 'payload_bytes', label: 'Stream Payload Size', unit: 'bytes', lowerIsBetter: true },
    ],
  },
  {
    id: 'hydr-full-page',
    name: 'Full Page Hydration & DOM Claiming',
    category: 'ssr_hydration',
    executionMode: 'browser',
    description:
      'Hydrates 500 pre-rendered server HTML items in-place, verifying zero DOM node recreation via MutationObserver and interactive binding.',
    route: '/#/hydr-full-page',
    primaryMetricKey: 'hydration_ms',
    defaultIterations: 5,
    defaultWarmup: 2,
    metrics: [
      { key: 'hydration_ms', label: 'Hydration Duration', unit: 'ms', lowerIsBetter: true },
      { key: 'recreated_dom_nodes', label: 'Recreated DOM Nodes', unit: 'count', lowerIsBetter: true },
      { key: 'tbt_ms', label: 'Total Blocking Time', unit: 'ms', lowerIsBetter: true },
    ],
  },
  {
    id: 'hydr-selective-islands',
    name: 'Selective & Island Hydration (On-Interaction)',
    category: 'ssr_hydration',
    executionMode: 'browser',
    applicableFrameworks: ['drift'],
    description:
      'Defers hydration of 50 server-rendered DriftJS islands via hydrateOnInteraction, measuring initial setup cost and on-click wake latency.',
    route: '/#/hydr-selective-islands',
    primaryMetricKey: 'duration_ms',
    defaultIterations: 5,
    defaultWarmup: 2,
    metrics: [
      { key: 'duration_ms', label: 'Island Registration + Wake', unit: 'ms', lowerIsBetter: true },
      { key: 'initial_setup_ms', label: 'Deferred Setup Cost', unit: 'ms', lowerIsBetter: true },
    ],
  },

  // 7. Router & Memory
  {
    id: 'router-navigation',
    name: 'Router Transitions & Leak Check (200 Hops)',
    category: 'router_memory',
    executionMode: 'browser',
    description:
      'Executes 200 SPA route transitions across 5 routes, forces CDP garbage collection, and measures detached DOM nodes and heap delta.',
    route: '/#/router-navigation',
    primaryMetricKey: 'duration_ms',
    defaultIterations: 3,
    defaultWarmup: 1,
    metrics: [
      { key: 'duration_ms', label: '200 Transitions Duration', unit: 'ms', lowerIsBetter: true },
      { key: 'detached_nodes_count', label: 'Detached DOM Nodes', unit: 'count', lowerIsBetter: true },
      { key: 'leaked_vms', label: 'Leaked VM Instances', unit: 'count', lowerIsBetter: true },
      { key: 'heap_growth_mb', label: 'Post-GC Heap Delta', unit: 'mb', lowerIsBetter: true },
    ],
  },
  {
    id: 'mem-sustained-churn',
    name: 'Sustained Reactive Churn & GC Pause',
    category: 'router_memory',
    executionMode: 'browser',
    description:
      'Runs 100 rounds of 200-item list and component churn followed by CDP HeapProfiler.collectGarbage() to measure retained heap and GC pause.',
    route: '/#/mem-sustained-churn',
    primaryMetricKey: 'heap_growth_mb',
    defaultIterations: 3,
    defaultWarmup: 1,
    metrics: [
      { key: 'heap_growth_mb', label: 'Post-GC Heap Delta', unit: 'mb', lowerIsBetter: true },
      { key: 'total_gc_pause_ms', label: 'GC Collection Duration', unit: 'ms', lowerIsBetter: true },
      { key: 'duration_ms', label: 'Churn Execution Duration', unit: 'ms', lowerIsBetter: true },
    ],
  },

  // 8. Compiler & Build
  {
    id: 'compiler-aot-throughput',
    name: 'AOT Compiler Throughput (compile & compileToESM)',
    category: 'compiler_build',
    executionMode: 'node-compiler',
    applicableFrameworks: ['drift'],
    description:
      'Compiles small, medium, and large .drift SFCs through DriftLexer -> DriftParser -> DriftTransformer -> DriftGenerator -> compileToESM.',
    route: '/compiler/aot-throughput',
    primaryMetricKey: 'duration_ms',
    defaultIterations: 3,
    defaultWarmup: 1,
    metrics: [
      { key: 'duration_ms', label: 'Mean Compile Time / SFC', unit: 'ms', lowerIsBetter: true },
      { key: 'ops_per_sec', label: 'Compile Throughput', unit: 'ops_per_sec', lowerIsBetter: false },
      { key: 'bytecode_bytes', label: 'Avg Bytecode + ESM Bytes', unit: 'bytes', lowerIsBetter: true },
    ],
  },
  {
    id: 'compiler-bundle-scaling',
    name: 'Real Bundle Size Scaling Slope',
    category: 'compiler_build',
    executionMode: 'node-compiler',
    description:
      'Builds real 1-component and 25-component Vite production apps and measures base runtime footprint, per-component slope, and gzip size.',
    route: '/compiler/bundle-scaling',
    primaryMetricKey: 'slope_kb_per_comp',
    defaultIterations: 1,
    defaultWarmup: 0,
    metrics: [
      { key: 'slope_kb_per_comp', label: 'Slope (kB / Component)', unit: 'kb', lowerIsBetter: true },
      { key: 'base_runtime_kb', label: 'Base Runtime Footprint', unit: 'kb', lowerIsBetter: true },
      { key: 'compressed_25_kb', label: '25-Comp Gzip Size', unit: 'kb', lowerIsBetter: true },
    ],
  },
  {
    id: 'compiler-cold-build',
    name: 'Production Vite Build Latency',
    category: 'compiler_build',
    executionMode: 'node-compiler',
    description:
      'Measures real Vite production build duration and emitted JS bundle footprint for the framework benchmark application.',
    route: '/compiler/cold-build',
    primaryMetricKey: 'cold_build_sec',
    defaultIterations: 1,
    defaultWarmup: 0,
    metrics: [
      { key: 'cold_build_sec', label: 'Cold Build Duration', unit: 'sec', lowerIsBetter: true },
      { key: 'dist_js_kb', label: 'Emitted JS Size', unit: 'kb', lowerIsBetter: true },
    ],
  },
] as const;

export const SCENARIO_MAP: ReadonlyMap<ScenarioId, ScenarioDefinition> = new Map(
  SCENARIO_DEFINITIONS.map((def) => [def.id, def])
);

export function getScenarioDefinition(id: ScenarioId): ScenarioDefinition {
  const def = SCENARIO_MAP.get(id);
  if (!def) {
    throw new Error(`Unknown scenario id: "${id}"`);
  }
  return def;
}

export function isScenarioApplicableToFramework(
  scenario: ScenarioDefinition,
  framework: FrameworkId
): boolean {
  if (!scenario.applicableFrameworks || scenario.applicableFrameworks.length === 0) {
    return true;
  }
  return scenario.applicableFrameworks.includes(framework);
}

/**
 * Validates whether an HTMLElement or Document contains the required contract elements.
 */
export function validateScenarioContract(root: { querySelector: (s: string) => unknown }): {
  readonly valid: boolean;
  readonly missing: readonly string[];
} {
  const missing: string[] = [];

  if (!root.querySelector(BENCH_CSS_SELECTORS.READY_CONTAINER)) {
    missing.push(`Ready container missing (${BENCH_CSS_SELECTORS.READY_CONTAINER})`);
  }
  if (!root.querySelector(BENCH_CSS_SELECTORS.TRIGGER_BTN) && !root.querySelector(BENCH_CSS_SELECTORS.INPUT_FIELD)) {
    missing.push(
      `Interactive target missing (either ${BENCH_CSS_SELECTORS.TRIGGER_BTN} or ${BENCH_CSS_SELECTORS.INPUT_FIELD})`
    );
  }
  if (!root.querySelector(BENCH_CSS_SELECTORS.OUTPUT_ELEM)) {
    missing.push(`Output observation node missing (${BENCH_CSS_SELECTORS.OUTPUT_ELEM})`);
  }

  return {
    valid: missing.length === 0,
    missing,
  };
}
