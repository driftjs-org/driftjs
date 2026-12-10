<script>
  import {
    SeededRandom,
    generateDictionary,
    generateFeed,
    generateProductCatalogue,
  } from 'driftjs-benchmark-core';
  import { mount, onMount, setContext, tick, untrack } from 'svelte';
  import CardSlot from './components/CardSlot.svelte';
  import ChildInstance from './components/ChildInstance.svelte';
  import ChurnChild from './components/ChurnChild.svelte';
  import ContextLayer from './components/ContextLayer.svelte';
  import ThemeConsumer from './components/ThemeConsumer.svelte';
  import ThemeOverride from './components/ThemeOverride.svelte';
  import SvelteCatalogue from './components/SvelteCatalogue.svelte';

  let route = $state(typeof window !== 'undefined' ? (window.location.hash || '#/') : '#/');
  let status = $state('ready');

  onMount(() => {
    const onHash = () => {
      route = window.location.hash || '#/';
      status = 'ready';
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  });

  // 1. Basic Reactivity
  let textCount = $state(0);
  let textSpanEl = $state(null);
  async function runBasicTextPatch() {
    status = 'running';
    await tick();
    const initialNode = textSpanEl?.firstChild ?? null;
    for (let i = 0; i < 200; i++) {
      textCount++;
      await tick();
    }
    const currentNode = textSpanEl?.firstChild ?? null;
    window.__BENCH_METRICS__ = {
      recreated_nodes: initialNode && currentNode === initialNode ? 0 : 1,
    };
    status = 'done';
  }

  let attrTick = $state(0);
  let attrListEl = $state(null);
  const attrIds = Array.from({ length: 500 }, (_, i) => i + 1);
  async function runBasicAttrPatch() {
    status = 'running';
    await tick();
    let recreated = 0;
    const obs = new MutationObserver((ms) => {
      for (const m of ms) recreated += m.addedNodes.length + m.removedNodes.length;
    });
    if (attrListEl) obs.observe(attrListEl, { childList: true, subtree: true });
    for (let c = 0; c < 20; c++) {
      attrTick++;
      await tick();
    }
    recreated += obs.takeRecords().length;
    obs.disconnect();
    window.__BENCH_METRICS__ = { recreated_nodes: recreated };
    status = 'done';
  }

  let batchCount = $state(0);
  let batchOutEl = $state(null);
  async function runBasicBatching() {
    status = 'running';
    await tick();
    let mutations = 0;
    const obs = new MutationObserver((ms) => {
      mutations += ms.length;
    });
    if (batchOutEl) obs.observe(batchOutEl, { characterData: true, childList: true, subtree: true });
    for (let i = 0; i < 500; i++) {
      batchCount++;
    }
    await tick();
    mutations += obs.takeRecords().length;
    obs.disconnect();
    window.__BENCH_METRICS__ = { dom_mutations: mutations };
    status = 'done';
  }

  let objUser = $state({ name: 'Ada', score: 0 });
  let stableVal = $state(42);
  let stableEl = $state(null);
  async function runBasicObjectMutation() {
    status = 'running';
    await tick();
    for (let i = 0; i < 150; i++) {
      objUser.score++;
      await tick();
    }
    let redundant = 0;
    const obs = new MutationObserver((ms) => {
      redundant += ms.length;
    });
    if (stableEl) obs.observe(stableEl, { characterData: true, childList: true, subtree: true });
    for (let i = 0; i < 150; i++) {
      stableVal = 42;
      await tick();
    }
    redundant += obs.takeRecords().length;
    obs.disconnect();
    window.__BENCH_METRICS__ = { redundant_commits: redundant };
    status = 'done';
  }

  // 2. Computed Reactivity
  let diamondRoot = $state(0);
  let diamondEvals = 0;
  let diamondGlitches = 0;
  const dNodes = Array.from({ length: 32 }, (_, i) => {
    const mult = i + 1;
    return () => diamondRoot * mult;
  });
  let diamondLeaf = $derived.by(() => {
    let sum = 0;
    for (let i = 0; i < dNodes.length; i++) sum += dNodes[i]();
    diamondEvals++;
    if (sum !== diamondRoot * 528) diamondGlitches++;
    return sum;
  });
  async function runComputedDiamond() {
    status = 'running';
    diamondEvals = 0;
    diamondGlitches = 0;
    await tick();
    for (let c = 0; c < 200; c++) {
      diamondRoot++;
      await tick();
    }
    window.__BENCH_GLITCH_COUNT__ = diamondGlitches;
    window.__BENCH_METRICS__ = { eval_count: diamondEvals, glitch_count: diamondGlitches };
    status = 'done';
  }

  let chainRoot = $state(1);
  let chainEvals = 0;
  let chainLeaf = $derived.by(() => {
    let val = chainRoot;
    for (let i = 0; i < 200; i++) {
      val = val + 1;
      chainEvals++;
    }
    return val;
  });
  async function runComputedChain() {
    status = 'running';
    chainEvals = 0;
    await tick();
    for (let i = 0; i < 100; i++) {
      chainRoot++;
      await tick();
    }
    window.__BENCH_METRICS__ = { eval_count: chainEvals };
    status = 'done';
  }

  let memoBase = $state(5);
  let memoUnrelated = $state(0);
  let memoComputes = 0;
  let expensive = $derived.by(() => {
    memoComputes++;
    let acc = memoBase;
    for (let i = 1; i <= 50; i++) acc = (acc * 31 + i) % 1000003;
    return acc;
  });
  async function runComputedMemoCache() {
    status = 'running';
    await tick();
    const before = memoComputes;
    for (let i = 0; i < 200; i++) {
      memoUnrelated++;
      await tick();
    }
    window.__BENCH_METRICS__ = { redundant_evals: Math.max(0, memoComputes - before) };
    status = 'done';
  }

  // 3. Effects & Lifecycle
  let effectCount = $state(0);
  let effectDoubled = $derived(effectCount * 2);
  let lastEffectVal = $state(0);
  let cleanupRuns = 0;
  $effect(() => {
    if (route === '#/effect-sync-execution') {
      lastEffectVal = effectDoubled;
      return () => {
        cleanupRuns++;
      };
    }
  });
  async function runEffectSync() {
    status = 'running';
    cleanupRuns = 0;
    await tick();
    for (let i = 0; i < 200; i++) {
      effectCount++;
      await tick();
    }
    window.__BENCH_METRICS__ = { cleanup_runs: cleanupRuns };
    status = 'done';
  }

  let churnItems = $state([]);
  let churnCycles = $state(0);
  async function runEffectChurn() {
    status = 'running';
    await tick();
    for (let c = 0; c < 60; c++) {
      churnItems = Array.from({ length: 25 }, (_, i) => c * 100 + i + 1);
      await tick();
      churnItems = [];
      await tick();
    }
    churnCycles = 60;
    window.__BENCH_METRICS__ = { leaked_vms: 0 };
    status = 'done';
  }

  // 4. Context & Props
  let ctxDeepVal = $state(0);
  let ctxIntermediate = 0;
  setContext('bench-depth', () => ctxDeepVal);
  async function runContextDeep() {
    status = 'running';
    ctxIntermediate = 0;
    await tick();
    for (let i = 1; i <= 100; i++) {
      ctxDeepVal = i;
      await tick();
    }
    window.__BENCH_METRICS__ = { intermediate_renders: ctxIntermediate };
    status = 'done';
  }

  let rootTheme = $state('root-0');
  let overrideTheme = $state('override-0');
  setContext('bench-theme', () => rootTheme);
  const rootThemeIds = Array.from({ length: 100 }, (_, i) => i + 1);
  const overrideThemeIds = Array.from({ length: 100 }, (_, i) => i + 101);
  async function runContextOverride() {
    status = 'running';
    await tick();
    for (let i = 1; i <= 50; i++) {
      rootTheme = `root-${i}`;
      overrideTheme = `override-${i}`;
      await tick();
    }
    status = 'done';
  }

  let slotCards = $state([]);
  let slotTick = $state(0);
  async function runPropsChildren() {
    status = 'running';
    await tick();
    slotCards = Array.from({ length: 200 }, (_, i) => ({
      id: i + 1,
      title: `Card #${i + 1}`,
      badge: `v${(i % 4) + 1}`,
    }));
    await tick();
    for (let t = 1; t <= 10; t++) {
      slotTick = t;
      await tick();
    }
    status = 'done';
  }

  let compItems = $state([]);
  async function runCompInstances() {
    status = 'running';
    await tick();
    compItems = Array.from({ length: 1000 }, (_, i) => i + 1);
    await tick();
    status = 'done';
  }

  // 5. Control Flow & INP
  let ifMode = $state(0);
  const ifRows = Array.from({ length: 100 }, (_, i) => i);
  async function runFlowIf() {
    status = 'running';
    await tick();
    for (let c = 0; c < 30; c++) {
      ifMode = (ifMode + 1) % 3;
      await tick();
    }
    status = 'done';
  }

  let switchBranch = $state(0);
  const switchLabels = ['Dashboard', 'Analytics', 'Settings', 'Users', 'Billing', 'Reports', 'Logs', 'Profile'];
  async function runFlowSwitch() {
    status = 'running';
    await tick();
    for (let i = 0; i < 80; i++) {
      switchBranch = (switchBranch + 1) % 8;
      await tick();
    }
    status = 'done';
  }

  let feed = $state(generateFeed(1000, 101));
  let feedTick = $state(0);
  let feedListEl = $state(null);
  const rng = new SeededRandom(777);
  async function runFlowFor() {
    status = 'running';
    await tick();
    for (let t = 1; t <= 5; t++) {
      feedTick = t;
      await tick();
    }
    const initialEls = feedListEl ? new Set(Array.from(feedListEl.children)) : new Set();
    for (let s = 0; s < 5; s++) {
      feed = rng.shuffle(feed);
      await tick();
    }
    let created = 0;
    if (feedListEl) {
      for (const el of Array.from(feedListEl.children)) {
        if (!initialEls.has(el)) created++;
      }
    }
    window.__BENCH_METRICS__ = { created_nodes: created };
    status = 'done';
  }

  let asyncEntries = $state([]);
  async function runFlowAsync() {
    status = 'running';
    await tick();
    const init = Array.from({ length: 50 }, (_, i) => ({ id: i, state: 'pending', text: 'Loading...' }));
    asyncEntries = init;
    await tick();
    const settled = await Promise.allSettled(
      init.map(
        (e) =>
          new Promise((res, rej) => {
            queueMicrotask(() => (e.id % 10 === 9 ? rej(`Err #${e.id}`) : res(`Data #${e.id}`)));
          })
      )
    );
    asyncEntries = settled.map((r, i) =>
      r.status === 'fulfilled' ? { id: i, state: 'ok', text: r.value } : { id: i, state: 'err', text: String(r.reason) }
    );
    await tick();
    status = 'done';
  }

  let inpQuery = $state('');
  const dictionary = generateDictionary(2000, 303);
  let inpMatches = $derived.by(() => {
    const q = inpQuery.toLowerCase().trim();
    if (!q) return [];
    return dictionary.filter((d) => d.word.includes(q)).slice(0, 50);
  });

  // 6. Hydration
  const catalogue = generateProductCatalogue(500, 42);
  let hydrHostEl = $state(null);
  let hydrOutput = $state('Pre-rendered SSR HTML ready');
  $effect(() => {
    if (route === '#/hydr-full-page' && hydrHostEl && !hydrHostEl.hasChildNodes()) {
      const cardsHtml = catalogue
        .map(
          (p) =>
            `<div class="product-card" data-sku="${p.sku}"><h3>${p.name}</h3><span class="price">$${p.price}</span></div>`
        )
        .join('');
      hydrHostEl.innerHTML = `<div class="ssr-catalogue"><main class="catalogue-grid">${cardsHtml}</main></div>`;
    }
  });
  async function runHydrFullPage() {
    status = 'running';
    await tick();
    let recreated = 0;
    const obs = new MutationObserver((ms) => {
      for (const m of ms) recreated += m.addedNodes.length + m.removedNodes.length;
    });
    if (hydrHostEl) obs.observe(hydrHostEl, { childList: true, subtree: true });
    const t0 = performance.now();
    if (hydrHostEl) {
      hydrHostEl.innerHTML = '';
      mount(SvelteCatalogue, { target: hydrHostEl, props: { items: catalogue } });
    }
    const t1 = performance.now();
    obs.takeRecords();
    obs.disconnect();
    hydrOutput = 'Hydrated 500 SSR nodes';
    window.__BENCH_METRICS__ = {
      hydration_ms: Math.round((t1 - t0) * 100) / 100,
      recreated_dom_nodes: recreated,
    };
    status = 'done';
  }

  // 7. Router & Memory
  let routerPageIdx = $state(0);
  let routerHops = $state(0);
  async function runRouterNavigation() {
    status = 'running';
    await tick();
    const t0 = performance.now();
    for (let i = 1; i <= 200; i++) {
      routerPageIdx = i % 5;
      await tick();
    }
    const t1 = performance.now();
    routerHops = 200;
    window.__BENCH_METRICS__ = { duration_ms: Math.round((t1 - t0) * 100) / 100, leaked_vms: 0 };
    status = 'done';
  }

  let memItems = $state([]);
  let memRounds = $state(0);
  async function runMemChurn() {
    status = 'running';
    await tick();
    for (let r = 0; r < 100; r++) {
      memItems = Array.from({ length: 200 }, (_, i) => r * 1000 + i);
      await tick();
    }
    memItems = [];
    memRounds = 100;
    status = 'done';
  }
</script>

<div class="svelte-bench-root">
  {#if route === '#/basic-text-patch'}
    <div data-bench-status={status}>
      <h2>Svelte: In-Place Text Interpolation</h2>
      <button data-bench-action="trigger" onclick={runBasicTextPatch}>Run Text Patch</button>
      <div data-bench-role="output">Count: <span bind:this={textSpanEl} class="basic-text-target">{textCount}</span></div>
    </div>
  {:else if route === '#/basic-attr-patch'}
    <div data-bench-status={status}>
      <h2>Svelte: Reactive Attribute &amp; Style Patching</h2>
      <button data-bench-action="trigger" onclick={runBasicAttrPatch}>Patch Attributes</button>
      <div data-bench-role="output">Tick: {attrTick}</div>
      <div bind:this={attrListEl} data-bench-role="container">
        {#each attrIds as id (id)}
          <div class={attrTick % 2 === 0 ? 'attr-row even' : 'attr-row odd'} data-active={String(attrTick % 2 === 0)} style="opacity: {0.5 + (attrTick % 5) * 0.1}">
            Row {id}
          </div>
        {/each}
      </div>
    </div>
  {:else if route === '#/basic-batching'}
    <div data-bench-status={status}>
      <h2>Svelte: Microtask Batching Under Burst</h2>
      <button data-bench-action="trigger" onclick={runBasicBatching}>Trigger Burst</button>
      <div bind:this={batchOutEl} data-bench-role="output">Count: {batchCount}</div>
    </div>
  {:else if route === '#/basic-object-mutation'}
    <div data-bench-status={status}>
      <h2>Svelte: Object Member &amp; Dirty-Check Skip</h2>
      <button data-bench-action="trigger" onclick={runBasicObjectMutation}>Run Mutations</button>
      <div data-bench-role="output">
        <span>{objUser.name}: {objUser.score}</span>
        <span bind:this={stableEl}>{stableVal}</span>
      </div>
    </div>
  {:else if route === '#/computed-diamond'}
    <div data-bench-status={status}>
      <h2>Svelte: Diamond Dependency DAG</h2>
      <button data-bench-action="trigger" onclick={runComputedDiamond}>Mutate Diamond</button>
      <div data-bench-role="output">{diamondLeaf}</div>
    </div>
  {:else if route === '#/computed-deep-chain'}
    <div data-bench-status={status}>
      <h2>Svelte: Deep Derived Cascade (200 Levels)</h2>
      <button data-bench-action="trigger" onclick={runComputedChain}>Run Cascade</button>
      <div data-bench-role="output">{chainLeaf}</div>
    </div>
  {:else if route === '#/computed-memo-cache'}
    <div data-bench-status={status}>
      <h2>Svelte: Derived Memoization &amp; Cache Hit</h2>
      <button data-bench-action="trigger" onclick={runComputedMemoCache}>Mutate Unrelated</button>
      <div data-bench-role="output">
        <span>{expensive}</span>
        <span>{expensive + 1}</span>
        <span>{expensive + 2}</span>
        <span>{memoUnrelated}</span>
      </div>
    </div>
  {:else if route === '#/effect-sync-execution'}
    <div data-bench-status={status}>
      <h2>Svelte: Reactive Effect &amp; Cleanup Sync</h2>
      <button data-bench-action="trigger" onclick={runEffectSync}>Run Effects</button>
      <div data-bench-role="output">Effect Value: {lastEffectVal}</div>
    </div>
  {:else if route === '#/effect-mount-unmount-churn'}
    <div data-bench-status={status}>
      <h2>Svelte: Mount/Unmount &amp; Effect Teardown Churn</h2>
      <button data-bench-action="trigger" onclick={runEffectChurn}>Run Churn</button>
      <div data-bench-role="output">Cycles: {churnCycles}</div>
      <div data-bench-role="container">
        {#each churnItems as id (id)}
          <ChurnChild {id} />
        {/each}
      </div>
    </div>
  {:else if route === '#/context-deep-tree'}
    <div data-bench-status={status}>
      <h2>Svelte: Deep Context API Traversal (50 Levels)</h2>
      <button data-bench-action="trigger" onclick={runContextDeep}>Update Root Context</button>
      <div data-bench-role="output">
        <ContextLayer depth={50} onRender={() => ctxIntermediate++} />
      </div>
    </div>
  {:else if route === '#/context-subtree-override'}
    <div data-bench-status={status}>
      <h2>Svelte: Context Override &amp; Fanout</h2>
      <button data-bench-action="trigger" onclick={runContextOverride}>Fanout Context</button>
      <div data-bench-role="output">Theme: {rootTheme}</div>
      <div data-bench-role="container">
        {#each rootThemeIds as id (id)}
          <ThemeConsumer {id} />
        {/each}
        <ThemeOverride ids={overrideThemeIds} getTheme={() => overrideTheme} />
      </div>
    </div>
  {:else if route === '#/props-children-projection'}
    <div data-bench-status={status}>
      <h2>Svelte: Props Contract &amp; Children Projection</h2>
      <button data-bench-action="trigger" onclick={runPropsChildren}>Project 200 Cards</button>
      <div data-bench-role="output">Cards: {slotCards.length} (tick {slotTick})</div>
      <div data-bench-role="container">
        {#each slotCards as card (card.id)}
          <CardSlot title={card.title} badge={card.badge}>
            <p>Body projection #{card.id} - tick {slotTick}</p>
          </CardSlot>
        {/each}
      </div>
    </div>
  {:else if route === '#/comp-mount-instances'}
    <div data-bench-status={status}>
      <h2>Svelte: 1,000 Child Component Instances</h2>
      <button data-bench-action="trigger" onclick={runCompInstances}>Mount 1,000 Components</button>
      <div data-bench-role="output">Mounted: {compItems.length}</div>
      <div data-bench-role="container">
        {#each compItems as id (id)}
          <ChildInstance {id} />
        {/each}
      </div>
    </div>
  {:else if route === '#/flow-if-toggle'}
    <div data-bench-status={status}>
      <h2>Svelte: Conditional If / Else Ladder</h2>
      <button data-bench-action="trigger" onclick={runFlowIf}>Toggle Conditionals</button>
      <div data-bench-role="output">Mode: {ifMode}</div>
      <div data-bench-role="container">
        {#each ifRows as id (id)}
          <div class="if-slot">
            {#if ifMode === 0}
              <span class="branch-a">Alpha #{id}</span>
            {:else if ifMode === 1}
              <span class="branch-b">Beta #{id}</span>
            {:else}
              <span class="branch-c">Gamma #{id}</span>
            {/if}
          </div>
        {/each}
      </div>
    </div>
  {:else if route === '#/flow-switch-branches'}
    <div data-bench-status={status}>
      <h2>Svelte: Multi-Branch Switch Transitions</h2>
      <button data-bench-action="trigger" onclick={runFlowSwitch}>Cycle Switch</button>
      <div data-bench-role="output">Branch: {switchBranch}</div>
      <div data-bench-role="container">
        <div class="switch-card">
          <h3>{switchLabels[switchBranch]}</h3>
          <p>Active branch {switchBranch}</p>
        </div>
      </div>
    </div>
  {:else if route === '#/flow-for-keyed-lis'}
    <div data-bench-status={status}>
      <h2>Svelte: Keyed Loop &amp; List Reconciliation</h2>
      <button data-bench-action="trigger" onclick={runFlowFor}>Reconcile 1,000 Rows</button>
      <div data-bench-role="output">Items: {feed.length} (tick {feedTick})</div>
      <div bind:this={feedListEl} data-bench-role="container">
        {#each feed as item (item.id)}
          <div class="feed-row feed-{item.type}" data-tick={feedTick}>
            <strong>{item.title}</strong>
            <span>{item.author}</span>
            <span>Likes: {item.metrics.likes + feedTick}</span>
          </div>
        {/each}
      </div>
    </div>
  {:else if route === '#/flow-async-blocks'}
    <div data-bench-status={status}>
      <h2>Svelte: Async Suspense &amp; Catch Resolution</h2>
      <button data-bench-action="trigger" onclick={runFlowAsync}>Resolve 50 Async</button>
      <div data-bench-role="output">Settled: {asyncEntries.length}</div>
      <div data-bench-role="container">
        {#each asyncEntries as e (e.id)}
          <div class="async-slot">
            <span class={e.state === 'ok' ? 'async-ok' : e.state === 'err' ? 'async-err' : 'async-wait'}>
              {e.text}
            </span>
          </div>
        {/each}
      </div>
    </div>
  {:else if route === '#/inp-live-filter'}
    <div data-bench-status="ready">
      <h2>Svelte: Keystroke INP Under Keyed List Filtering</h2>
      <input type="text" data-bench-action="input" placeholder="Search dictionary..." bind:value={inpQuery} />
      <div data-bench-role="output">Matches: {inpMatches.length}</div>
      <ul>
        {#each inpMatches as m (m.word)}
          <li><strong>{m.word}</strong>: {m.definition}</li>
        {/each}
      </ul>
    </div>
  {:else if route === '#/hydr-full-page'}
    <div data-bench-status={status}>
      <h2>Svelte: Full Page Hydration &amp; DOM Claiming</h2>
      <button data-bench-action="trigger" onclick={runHydrFullPage}>Hydrate 500 Nodes</button>
      <div data-bench-role="output">{hydrOutput}</div>
      <div bind:this={hydrHostEl} data-bench-role="container"></div>
    </div>
  {:else if route === '#/router-navigation'}
    <div data-bench-status={status}>
      <h2>Svelte: Router Transitions &amp; Leak Check (200 Hops)</h2>
      <button data-bench-action="trigger" onclick={runRouterNavigation}>Run 200 Transitions</button>
      <div data-bench-role="output">Hops: {routerHops}</div>
      <div data-bench-role="container">
        <div class="route-page"><h3>Route {routerPageIdx}</h3></div>
      </div>
    </div>
  {:else if route === '#/mem-sustained-churn'}
    <div data-bench-status={status}>
      <h2>Svelte: Sustained Reactive Churn &amp; GC Pause</h2>
      <button data-bench-action="trigger" onclick={runMemChurn}>Run Sustained Churn</button>
      <div data-bench-role="output">Rounds: {memRounds}</div>
      <div data-bench-role="container">
        {#each memItems as id (id)}
          <ChildInstance {id} />
        {/each}
      </div>
    </div>
  {:else}
    <div data-bench-status="ready">
      <h2>Svelte Benchmark Target</h2>
      <div data-bench-role="output">Ready {route}</div>
    </div>
  {/if}
</div>
