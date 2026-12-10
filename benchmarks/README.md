# DriftJS Feature-Wise Benchmark Suite

The DriftJS Feature-Wise Benchmark Suite measures real runtime, server-rendering, hydration, routing, memory, and AOT compilation performance across DriftJS's core feature pillars—both standalone (`--frameworks=drift`) and comparatively against Vanilla JS, React 19, SolidJS, Svelte 5, and Vue 3.5.

---

## Feature Categories

### 1. Basic Reactivity
- **`basic-text-patch`**: In-place text interpolation (`{count}`), verifying `Text` node identity preservation.
- **`basic-attr-patch`**: Dynamic class, style, and `data-*` attribute patching across 500 elements.
- **`basic-batching`**: Synchronous burst of 500 `state()` mutations coalesced via `queueMicrotask`, verified via `MutationObserver`.
- **`basic-object-mutation`**: Nested member mutations (`user.score++`) and `Object.is` unchanged-value short-circuiting.

### 2. Computed Reactivity
- **`computed-diamond`**: Root `state()` fanning through 32 intermediate `derive()` nodes into a leaf `derive()`, verifying zero glitches and exact evaluation counts.
- **`computed-deep-chain`**: 200-level sequential `derive()` cascade propagation.
- **`computed-memo-cache`**: Expensive `derive()` memoization while unrelated state mutates 200 times.

### 3. Effects and Lifecycle
- **`effect-sync-execution`**: Reactive `effect()` re-runs with cleanup teardown callbacks.
- **`effect-mount-unmount-churn`**: 60 mount/unmount cycles of 25 child `.drift` components tracking `DriftClientVM.activeVMCount`.

### 4. Context and Props
- **`context-deep-tree`**: 50-level nested component tree providing `createContext` at root and injecting solely at leaf.
- **`context-subtree-override`**: Root provider with mid-tree subtree override across 200 consumers.
- **`props-children-projection`**: Immutable `props()` contracts and `{children}` slot projection across 200 cards.
- **`comp-mount-instances`**: Mounting 1,000 discrete child component instances with local reactive state.

### 5. Control Flow and INP
- **`flow-if-toggle`**: 100 conditional `@if / @else if / @else` regions toggled across 30 cycles.
- **`flow-switch-branches`**: 8-way `@switch / @case / @default` view transitions.
- **`flow-for-keyed-lis`**: 1,000-row keyed `@for` row patching and deterministic LIS shuffle (`created_nodes === 0`).
- **`flow-async-blocks`**: 50 concurrent `@async / @fallback / @catch` promise boundaries.
- **`inp-live-filter`**: Real `PerformanceObserver` (`event`) INP during live 2,000-entry dictionary filtering.

### 6. SSR and Hydration
- **`ssr-render-string`**: Headless `renderToString` throughput (`req/s`, `p99`, RSS delta, HTML bytes).
- **`ssr-render-stream`**: Real `ReadableStream` `renderToStream` TTFB and completion latency.
- **`hydr-full-page`**: In-place client `hydrate()` over 500 pre-rendered server HTML items (`recreated_dom_nodes` via `MutationObserver`, TBT via `longtask`).
- **`hydr-selective-islands`**: DriftJS `hydrateOnInteraction` deferred island setup and wake latency.

### 7. Router and Memory
- **`router-navigation`**: 200 `driftjs-router` (`createRouter` + `RouterView`) transitions followed by CDP `HeapProfiler.collectGarbage()`.
- **`mem-sustained-churn`**: 100 rounds of 200-item list/component churn followed by CDP GC heap delta measurement.

### 8. Compiler and Build
- **`compiler-aot-throughput`**: Real `compile()` and `compileToESM()` throughput across small, medium, and large `.drift` SFCs.
- **`compiler-bundle-scaling`**: Real `vite build` output comparison between 1-component and 25-component apps.
- **`compiler-cold-build`**: Real timed `vite build` duration and emitted JS footprint.

---

## Running Benchmarks

```bash
# Build all packages & framework targets first
pnpm build

# Run full feature-wise benchmark suite across all frameworks
./benchmarks/run-benchmarks.sh

# Run DriftJS-only feature benchmarks quickly
./node_modules/.bin/tsx benchmarks/runner/src/cli-runner.ts --frameworks=drift --iterations=3

# Filter by feature category or specific scenarios
./node_modules/.bin/tsx benchmarks/runner/src/cli-runner.ts --categories=basic_reactivity,computed_reactivity --frameworks=drift,solid,svelte

# Launch interactive results dashboard
pnpm bench:dashboard
```
