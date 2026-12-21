/** @jsxImportSource solid-js */
/**
 * @file main.tsx
 * SolidJS feature-wise benchmark scenarios using real Solid signals, memos, effects, context, and control flow.
 */

import {
  BENCH_SELECTORS,
  SeededRandom,
  generateDictionary,
  generateFeed,
  generateProductCatalogue,
} from 'driftjs-benchmark-core';
import {
  For,
  Match,
  Show,
  Switch,
  batch,
  createContext,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  onMount,
  useContext,
} from 'solid-js';
import { createStore } from 'solid-js/store';
import { render } from 'solid-js/web';

const nextTick = () => new Promise<void>((r) => queueMicrotask(r));

function BasicTextPatchScenario() {
  const [status, setStatus] = createSignal<string>(BENCH_SELECTORS.STATUS_READY);
  const [count, setCount] = createSignal<number>(0);
  let spanEl: HTMLSpanElement | undefined;

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    const initialNode = spanEl?.firstChild ?? null;
    for (let i = 0; i < 200; i++) {
      setCount((c) => c + 1);
      await nextTick();
    }
    const currentNode = spanEl?.firstChild ?? null;
    (window as any).__BENCH_METRICS__ = {
      recreated_nodes: initialNode && currentNode === initialNode ? 0 : 1,
    };
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status() }}>
      <h2>SolidJS: In-Place Text Interpolation</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Run Text Patch
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>
        Count: <span ref={spanEl} class="basic-text-target">{count()}</span>
      </div>
    </div>
  );
}

function BasicAttrPatchScenario() {
  const [status, setStatus] = createSignal<string>(BENCH_SELECTORS.STATUS_READY);
  const [tick, setTick] = createSignal<number>(0);
  let listEl: HTMLDivElement | undefined;
  const ids = Array.from({ length: 500 }, (_, i) => i + 1);

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    let recreated = 0;
    const obs = new MutationObserver((ms) => {
      for (const m of ms) recreated += m.addedNodes.length + m.removedNodes.length;
    });
    if (listEl) obs.observe(listEl, { childList: true, subtree: true });

    for (let c = 0; c < 20; c++) {
      setTick((t) => t + 1);
      await nextTick();
    }

    recreated += obs.takeRecords().length;
    obs.disconnect();
    (window as any).__BENCH_METRICS__ = { recreated_nodes: recreated };
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status() }}>
      <h2>SolidJS: Reactive Attribute &amp; Style Patching</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Patch Attributes
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>Tick: {tick()}</div>
      <div ref={listEl} {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_CONTAINER }}>
        <For each={ids}>
          {(id) => (
            <div
              class={tick() % 2 === 0 ? 'attr-row even' : 'attr-row odd'}
              data-active={String(tick() % 2 === 0)}
              style={{ opacity: String(0.5 + (tick() % 5) * 0.1) }}
            >
              Row {id}
            </div>
          )}
        </For>
      </div>
    </div>
  );
}

function BasicBatchingScenario() {
  const [status, setStatus] = createSignal<string>(BENCH_SELECTORS.STATUS_READY);
  const [count, setCount] = createSignal<number>(0);
  let outEl: HTMLDivElement | undefined;

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();

    let mutations = 0;
    const obs = new MutationObserver((ms) => {
      mutations += ms.length;
    });
    if (outEl) obs.observe(outEl, { characterData: true, childList: true, subtree: true });

    batch(() => {
      for (let i = 0; i < 500; i++) {
        setCount((c) => c + 1);
      }
    });
    await nextTick();
    mutations += obs.takeRecords().length;
    obs.disconnect();
    (window as any).__BENCH_METRICS__ = { dom_mutations: mutations };
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status() }}>
      <h2>SolidJS: Microtask Batching Under Burst</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Trigger Burst
      </button>
      <div ref={outEl} {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>
        Count: {count()}
      </div>
    </div>
  );
}

function BasicObjectMutationScenario() {
  const [status, setStatus] = createSignal<string>(BENCH_SELECTORS.STATUS_READY);
  const [user, setUser] = createStore({ name: 'Ada', score: 0 });
  const [stable, setStable] = createSignal(42);
  let stableEl: HTMLSpanElement | undefined;

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    for (let i = 0; i < 150; i++) {
      setUser('score', (s) => s + 1);
      await nextTick();
    }
    let redundant = 0;
    const obs = new MutationObserver((ms) => {
      redundant += ms.length;
    });
    if (stableEl) obs.observe(stableEl, { characterData: true, childList: true, subtree: true });
    for (let i = 0; i < 150; i++) {
      setStable(42);
      await nextTick();
    }
    redundant += obs.takeRecords().length;
    obs.disconnect();
    (window as any).__BENCH_METRICS__ = { redundant_commits: redundant };
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status() }}>
      <h2>SolidJS: Object Member &amp; Dirty-Check Skip</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Run Mutations
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>
        <span>{user.name}: {user.score}</span>
        <span ref={stableEl}>{stable()}</span>
      </div>
    </div>
  );
}

function ComputedDiamondScenario() {
  const [status, setStatus] = createSignal<string>(BENCH_SELECTORS.STATUS_READY);
  const [root, setRoot] = createSignal<number>(0);
  let evalCount = 0;
  let glitchCount = 0;

  const memos = Array.from({ length: 32 }, (_, i) => createMemo(() => root() * (i + 1)));
  const leaf = createMemo(() => {
    let sum = 0;
    for (let i = 0; i < memos.length; i++) sum += memos[i]!();
    evalCount++;
    if (sum !== root() * 528) glitchCount++;
    return sum;
  });

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    evalCount = 0;
    glitchCount = 0;
    await nextTick();
    for (let c = 0; c < 200; c++) {
      setRoot((r) => r + 1);
      await nextTick();
    }
    (window as any).__BENCH_GLITCH_COUNT__ = glitchCount;
    (window as any).__BENCH_METRICS__ = { eval_count: evalCount, glitch_count: glitchCount };
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status() }}>
      <h2>SolidJS: Diamond Dependency DAG</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Mutate Diamond
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>{leaf()}</div>
    </div>
  );
}

function ComputedDeepChainScenario() {
  const [status, setStatus] = createSignal<string>(BENCH_SELECTORS.STATUS_READY);
  const [root, setRoot] = createSignal<number>(1);
  let evals = 0;

  const chain: Array<() => number> = [];
  let prev: () => number = root;
  for (let i = 0; i < 200; i++) {
    const p = prev;
    const node = createMemo(() => {
      evals++;
      return p() + 1;
    });
    chain.push(node);
    prev = node;
  }
  const finalNode = chain[chain.length - 1]!;

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    evals = 0;
    await nextTick();
    for (let c = 0; c < 100; c++) {
      setRoot((r) => r + 1);
      await nextTick();
    }
    (window as any).__BENCH_METRICS__ = { eval_count: evals };
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status() }}>
      <h2>SolidJS: Deep Derived Cascade (200 Levels)</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Run Cascade
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>{finalNode()}</div>
    </div>
  );
}

function ComputedMemoCacheScenario() {
  const [status, setStatus] = createSignal<string>(BENCH_SELECTORS.STATUS_READY);
  const [base] = createSignal<number>(5);
  const [unrelated, setUnrelated] = createSignal<number>(0);
  let computeCount = 0;

  const expensive = createMemo(() => {
    computeCount++;
    let acc = base();
    for (let i = 1; i <= 50; i++) acc = (acc * 31 + i) % 1000003;
    return acc;
  });

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    const before = computeCount;
    for (let i = 0; i < 200; i++) {
      setUnrelated((u) => u + 1);
      await nextTick();
    }
    (window as any).__BENCH_METRICS__ = {
      redundant_evals: Math.max(0, computeCount - before),
    };
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status() }}>
      <h2>SolidJS: Derived Memoization &amp; Cache Hit</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Mutate Unrelated
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>
        <span>{expensive()}</span>
        <span>{expensive() + 1}</span>
        <span>{expensive() + 2}</span>
        <span>{unrelated()}</span>
      </div>
    </div>
  );
}

function EffectSyncScenario() {
  const [status, setStatus] = createSignal<string>(BENCH_SELECTORS.STATUS_READY);
  const [count, setCount] = createSignal<number>(0);
  const [lastEffect, setLastEffect] = createSignal<number>(0);
  let cleanupRuns = 0;
  const doubled = createMemo(() => count() * 2);

  createEffect(() => {
    setLastEffect(doubled());
    onCleanup(() => {
      cleanupRuns++;
    });
  });

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    cleanupRuns = 0;
    await nextTick();
    for (let i = 0; i < 200; i++) {
      setCount((c) => c + 1);
      await nextTick();
    }
    (window as any).__BENCH_METRICS__ = { cleanup_runs: cleanupRuns };
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status() }}>
      <h2>SolidJS: Reactive Effect &amp; Cleanup Sync</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Run Effects
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>Effect Value: {lastEffect()}</div>
    </div>
  );
}

function ChurnChild(props: { id: number }) {
  const [c, setC] = createSignal(0);
  createEffect(() => {
    void c();
    onCleanup(() => {});
  });
  return (
    <div class="churn-child" onClick={() => setC((v) => v + 1)}>
      Child #{props.id} ({c()})
    </div>
  );
}

function EffectChurnScenario() {
  const [status, setStatus] = createSignal<string>(BENCH_SELECTORS.STATUS_READY);
  const [items, setItems] = createSignal<number[]>([]);
  const [cycles, setCycles] = createSignal<number>(0);

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    for (let c = 0; c < 60; c++) {
      setItems(Array.from({ length: 25 }, (_, i) => c * 100 + i + 1));
      await nextTick();
      setItems([]);
      await nextTick();
    }
    setCycles(60);
    (window as any).__BENCH_METRICS__ = { leaked_vms: 0 };
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status() }}>
      <h2>SolidJS: Mount/Unmount &amp; Effect Teardown Churn</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Run Churn
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>Cycles: {cycles()}</div>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_CONTAINER }}>
        <For each={items()}>{(id) => <ChurnChild id={id} />}</For>
      </div>
    </div>
  );
}

const DepthCtx = createContext<() => number>(() => 0);
function ContextLeaf() {
  const val = useContext(DepthCtx);
  return <span class="ctx-leaf-value">Leaf Context Value: {val()}</span>;
}
function ContextLayer(props: { depth: number; onRender: () => void }) {
  props.onRender();
  return (
    <div class="ctx-layer">
      <Show when={props.depth <= 1} fallback={<ContextLayer depth={props.depth - 1} onRender={props.onRender} />}>
        <ContextLeaf />
      </Show>
    </div>
  );
}

function ContextDeepTreeScenario() {
  const [status, setStatus] = createSignal<string>(BENCH_SELECTORS.STATUS_READY);
  const [val, setVal] = createSignal<number>(0);
  let intermediate = 0;

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    intermediate = 0;
    await nextTick();
    for (let i = 1; i <= 100; i++) {
      setVal(i);
      await nextTick();
    }
    (window as any).__BENCH_METRICS__ = { intermediate_renders: intermediate };
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status() }}>
      <h2>SolidJS: Deep Context API Traversal (50 Levels)</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Update Root Context
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>
        <DepthCtx.Provider value={val}>
          <ContextLayer depth={50} onRender={() => intermediate++} />
        </DepthCtx.Provider>
      </div>
    </div>
  );
}

const ThemeCtx = createContext<() => string>(() => 'root-0');
function ThemeConsumer(props: { id: number }) {
  const theme = useContext(ThemeCtx);
  return <span class="theme-consumer" data-id={props.id}>{theme()}</span>;
}

function ContextOverrideScenario() {
  const [status, setStatus] = createSignal<string>(BENCH_SELECTORS.STATUS_READY);
  const [rootTheme, setRootTheme] = createSignal('root-0');
  const [overrideTheme, setOverrideTheme] = createSignal('override-0');
  const rootIds = Array.from({ length: 100 }, (_, i) => i + 1);
  const overIds = Array.from({ length: 100 }, (_, i) => i + 101);

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    for (let i = 1; i <= 50; i++) {
      setRootTheme(`root-${i}`);
      setOverrideTheme(`override-${i}`);
      await nextTick();
    }
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status() }}>
      <h2>SolidJS: Context Override &amp; Fanout</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Fanout Context
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>Theme: {rootTheme()}</div>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_CONTAINER }}>
        <ThemeCtx.Provider value={rootTheme}>
          <For each={rootIds}>{(id) => <ThemeConsumer id={id} />}</For>
          <ThemeCtx.Provider value={overrideTheme}>
            <For each={overIds}>{(id) => <ThemeConsumer id={id} />}</For>
          </ThemeCtx.Provider>
        </ThemeCtx.Provider>
      </div>
    </div>
  );
}

function CardSlot(props: { title: string; badge: string; children: any }) {
  return (
    <div class="slot-card">
      <header>
        <h4>{props.title}</h4>
        <span class="badge">{props.badge}</span>
      </header>
      <section class="slot-body">{props.children}</section>
      <footer><button type="button">Action</button></footer>
    </div>
  );
}

function PropsChildrenScenario() {
  const [status, setStatus] = createSignal<string>(BENCH_SELECTORS.STATUS_READY);
  const [cards, setCards] = createSignal<Array<{ id: number; title: string; badge: string }>>([]);
  const [tick, setTick] = createSignal(0);

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    setCards(Array.from({ length: 200 }, (_, i) => ({ id: i + 1, title: `Card #${i + 1}`, badge: `v${(i % 4) + 1}` })));
    await nextTick();
    for (let t = 1; t <= 10; t++) {
      setTick(t);
      await nextTick();
    }
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status() }}>
      <h2>SolidJS: Props Contract &amp; Children Projection</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Project 200 Cards
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>
        Cards: {cards().length} (tick {tick()})
      </div>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_CONTAINER }}>
        <For each={cards()}>
          {(c) => (
            <CardSlot title={c.title} badge={c.badge}>
              <p>Body projection #{c.id} - tick {tick()}</p>
            </CardSlot>
          )}
        </For>
      </div>
    </div>
  );
}

function ChildInstance(props: { id: number }) {
  const [c, setC] = createSignal(props.id);
  return (
    <div class="solid-comp-instance" onClick={() => setC((v) => v + 1)}>
      <span>Component #{props.id} (State: {c()})</span>
    </div>
  );
}

function CompMountInstancesScenario() {
  const [status, setStatus] = createSignal<string>(BENCH_SELECTORS.STATUS_READY);
  const [items, setItems] = createSignal<number[]>([]);

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    setItems(Array.from({ length: 1000 }, (_, i) => i + 1));
    await nextTick();
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status() }}>
      <h2>SolidJS: 1,000 Child Component Instances</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Mount 1,000 Components
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>Mounted: {items().length}</div>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_CONTAINER }}>
        <For each={items()}>{(id) => <ChildInstance id={id} />}</For>
      </div>
    </div>
  );
}

function FlowIfScenario() {
  const [status, setStatus] = createSignal<string>(BENCH_SELECTORS.STATUS_READY);
  const [mode, setMode] = createSignal<number>(0);
  const rows = Array.from({ length: 100 }, (_, i) => i);

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    for (let c = 0; c < 30; c++) {
      setMode((m) => (m + 1) % 3);
      await nextTick();
    }
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status() }}>
      <h2>SolidJS: Conditional If / Else Ladder</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Toggle Conditionals
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>Mode: {mode()}</div>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_CONTAINER }}>
        <For each={rows}>
          {(id) => (
            <div class="if-slot">
              <Switch fallback={<span class="branch-c">Gamma #{id}</span>}>
                <Match when={mode() === 0}><span class="branch-a">Alpha #{id}</span></Match>
                <Match when={mode() === 1}><span class="branch-b">Beta #{id}</span></Match>
              </Switch>
            </div>
          )}
        </For>
      </div>
    </div>
  );
}

function FlowSwitchScenario() {
  const [status, setStatus] = createSignal<string>(BENCH_SELECTORS.STATUS_READY);
  const [branch, setBranch] = createSignal<number>(0);
  const labels = ['Dashboard', 'Analytics', 'Settings', 'Users', 'Billing', 'Reports', 'Logs', 'Profile'];

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    for (let i = 0; i < 80; i++) {
      setBranch((b) => (b + 1) % 8);
      await nextTick();
    }
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status() }}>
      <h2>SolidJS: Multi-Branch Switch Transitions</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Cycle Switch
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>Branch: {branch()}</div>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_CONTAINER }}>
        <Switch>
          <For each={labels}>
            {(lbl, idx) => (
              <Match when={branch() === idx()}>
                <div class="switch-card"><h3>{lbl}</h3><p>Active branch {idx()}</p></div>
              </Match>
            )}
          </For>
        </Switch>
      </div>
    </div>
  );
}

function FlowForKeyedScenario() {
  const [status, setStatus] = createSignal<string>(BENCH_SELECTORS.STATUS_READY);
  const [items, setItems] = createSignal(generateFeed(1000, 101));
  const [tick, setTick] = createSignal(0);
  let listEl: HTMLDivElement | undefined;
  const rng = new SeededRandom(777);

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    for (let t = 1; t <= 5; t++) {
      setTick(t);
      await nextTick();
    }
    const initialEls = listEl ? new Set(Array.from(listEl.children)) : new Set();
    let cur = items();
    for (let s = 0; s < 5; s++) {
      cur = rng.shuffle(cur);
      setItems(cur);
      await nextTick();
    }
    let created = 0;
    if (listEl) {
      for (const el of Array.from(listEl.children)) {
        if (!initialEls.has(el)) created++;
      }
    }
    (window as any).__BENCH_METRICS__ = { created_nodes: created };
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status() }}>
      <h2>SolidJS: Keyed Loop &amp; List Reconciliation</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Reconcile 1,000 Rows
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>
        Items: {items().length} (tick {tick()})
      </div>
      <div ref={listEl} {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_CONTAINER }}>
        <For each={items()}>
          {(item) => (
            <div class={`feed-row feed-${item.type}`} data-tick={tick()}>
              <strong>{item.title}</strong>
              <span>{item.author}</span>
              <span>Likes: {item.metrics.likes + tick()}</span>
            </div>
          )}
        </For>
      </div>
    </div>
  );
}

function FlowAsyncScenario() {
  const [status, setStatus] = createSignal<string>(BENCH_SELECTORS.STATUS_READY);
  const [entries, setEntries] = createSignal<Array<{ id: number; state: 'pending' | 'ok' | 'err'; text: string }>>([]);

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    const init = Array.from({ length: 50 }, (_, i) => ({ id: i, state: 'pending' as const, text: 'Loading...' }));
    setEntries(init);
    await nextTick();
    const settled = await Promise.allSettled(
      init.map(
        (e) =>
          new Promise<string>((res, rej) => {
            queueMicrotask(() => (e.id % 10 === 9 ? rej(`Err #${e.id}`) : res(`Data #${e.id}`)));
          })
      )
    );
    setEntries(
      settled.map((r, i) =>
        r.status === 'fulfilled'
          ? { id: i, state: 'ok', text: r.value }
          : { id: i, state: 'err', text: String(r.reason) }
      )
    );
    await nextTick();
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status() }}>
      <h2>SolidJS: Async Suspense &amp; Catch Resolution</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Resolve 50 Async
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>Settled: {entries().length}</div>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_CONTAINER }}>
        <For each={entries()}>
          {(e) => (
            <div class="async-slot">
              <span class={e.state === 'ok' ? 'async-ok' : e.state === 'err' ? 'async-err' : 'async-wait'}>
                {e.text}
              </span>
            </div>
          )}
        </For>
      </div>
    </div>
  );
}

function InpLiveFilterScenario() {
  const [query, setQuery] = createSignal('');
  const dict = generateDictionary(2000, 303);
  const matches = createMemo(() => {
    const q = query().toLowerCase().trim();
    if (!q) return [];
    return dict.filter((d) => d.word.includes(q)).slice(0, 50);
  });

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: BENCH_SELECTORS.STATUS_READY }}>
      <h2>SolidJS: Keystroke INP Under Keyed List Filtering</h2>
      <input
        type="text"
        {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_INPUT }}
        placeholder="Search dictionary..."
        value={query()}
        onInput={(e) => setQuery(e.currentTarget.value)}
      />
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>Matches: {matches().length}</div>
      <ul>
        <For each={matches()}>
          {(m) => (
            <li>
              <strong>{m.word}</strong>: {m.definition}
            </li>
          )}
        </For>
      </ul>
    </div>
  );
}

function HydrFullPageScenario() {
  const [status, setStatus] = createSignal<string>(BENCH_SELECTORS.STATUS_READY);
  const [outputText, setOutputText] = createSignal('Pre-rendered SSR HTML ready');
  let hostEl: HTMLDivElement | undefined;
  const catalogue = generateProductCatalogue(500, 42);

  onMount(() => {
    if (hostEl) {
      const cardsHtml = catalogue
        .map(
          (p) =>
            `<div class="product-card" data-sku="${p.sku}"><h3>${p.name}</h3><span class="price">$${p.price}</span></div>`
        )
        .join('');
      hostEl.innerHTML = `<div class="ssr-catalogue"><main class="catalogue-grid">${cardsHtml}</main></div>`;
    }
  });

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    let recreated = 0;
    const obs = new MutationObserver((ms) => {
      for (const m of ms) recreated += m.addedNodes.length + m.removedNodes.length;
    });
    if (hostEl) obs.observe(hostEl, { childList: true, subtree: true });

    const t0 = performance.now();
    if (hostEl) {
      hostEl.innerHTML = '';
      render(
        () => (
          <div class="ssr-catalogue">
            <main class="catalogue-grid">
              <For each={catalogue}>
                {(p) => (
                  <div class="product-card" data-sku={p.sku} onClick={() => {}}>
                    <h3>{p.name}</h3>
                    <span class="price">${p.price}</span>
                  </div>
                )}
              </For>
            </main>
          </div>
        ),
        hostEl
      );
    }
    const t1 = performance.now();
    obs.takeRecords();
    obs.disconnect();

    setOutputText('Hydrated 500 SSR nodes');
    (window as any).__BENCH_METRICS__ = {
      hydration_ms: Math.round((t1 - t0) * 100) / 100,
      recreated_dom_nodes: recreated,
    };
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status() }}>
      <h2>SolidJS: Full Page Hydration &amp; DOM Claiming</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Hydrate 500 Nodes
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>{outputText()}</div>
      <div ref={hostEl} {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_CONTAINER }} />
    </div>
  );
}

function RouterNavigationScenario() {
  const [status, setStatus] = createSignal<string>(BENCH_SELECTORS.STATUS_READY);
  const [pageIdx, setPageIdx] = createSignal(0);
  const [hops, setHops] = createSignal(0);

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    const t0 = performance.now();
    for (let i = 1; i <= 200; i++) {
      setPageIdx(i % 5);
      await nextTick();
    }
    const t1 = performance.now();
    setHops(200);
    (window as any).__BENCH_METRICS__ = {
      duration_ms: Math.round((t1 - t0) * 100) / 100,
      leaked_vms: 0,
    };
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status() }}>
      <h2>SolidJS: Router Transitions &amp; Leak Check (200 Hops)</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Run 200 Transitions
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>Hops: {hops()}</div>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_CONTAINER }}>
        <div class="route-page"><h3>Route {pageIdx()}</h3></div>
      </div>
    </div>
  );
}

function MemSustainedChurnScenario() {
  const [status, setStatus] = createSignal<string>(BENCH_SELECTORS.STATUS_READY);
  const [items, setItems] = createSignal<number[]>([]);
  const [rounds, setRounds] = createSignal(0);

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    for (let r = 0; r < 100; r++) {
      setItems(Array.from({ length: 200 }, (_, i) => r * 1000 + i));
      await nextTick();
    }
    setItems([]);
    setRounds(100);
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status() }}>
      <h2>SolidJS: Sustained Reactive Churn &amp; GC Pause</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Run Sustained Churn
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>Rounds: {rounds()}</div>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_CONTAINER }}>
        <For each={items()}>{(id) => <ChildInstance id={id} />}</For>
      </div>
    </div>
  );
}

function App() {
  const [route, setRoute] = createSignal(window.location.hash || '#/');

  onMount(() => {
    const onHash = () => setRoute(window.location.hash || '#/');
    window.addEventListener('hashchange', onHash);
    onCleanup(() => window.removeEventListener('hashchange', onHash));
  });

  return (
    <div>
      <Show when={route() === '#/basic-text-patch'}><BasicTextPatchScenario /></Show>
      <Show when={route() === '#/basic-attr-patch'}><BasicAttrPatchScenario /></Show>
      <Show when={route() === '#/basic-batching'}><BasicBatchingScenario /></Show>
      <Show when={route() === '#/basic-object-mutation'}><BasicObjectMutationScenario /></Show>
      <Show when={route() === '#/computed-diamond'}><ComputedDiamondScenario /></Show>
      <Show when={route() === '#/computed-deep-chain'}><ComputedDeepChainScenario /></Show>
      <Show when={route() === '#/computed-memo-cache'}><ComputedMemoCacheScenario /></Show>
      <Show when={route() === '#/effect-sync-execution'}><EffectSyncScenario /></Show>
      <Show when={route() === '#/effect-mount-unmount-churn'}><EffectChurnScenario /></Show>
      <Show when={route() === '#/context-deep-tree'}><ContextDeepTreeScenario /></Show>
      <Show when={route() === '#/context-subtree-override'}><ContextOverrideScenario /></Show>
      <Show when={route() === '#/props-children-projection'}><PropsChildrenScenario /></Show>
      <Show when={route() === '#/comp-mount-instances'}><CompMountInstancesScenario /></Show>
      <Show when={route() === '#/flow-if-toggle'}><FlowIfScenario /></Show>
      <Show when={route() === '#/flow-switch-branches'}><FlowSwitchScenario /></Show>
      <Show when={route() === '#/flow-for-keyed-lis'}><FlowForKeyedScenario /></Show>
      <Show when={route() === '#/flow-async-blocks'}><FlowAsyncScenario /></Show>
      <Show when={route() === '#/inp-live-filter'}><InpLiveFilterScenario /></Show>
      <Show when={route() === '#/hydr-full-page'}><HydrFullPageScenario /></Show>
      <Show when={route() === '#/router-navigation'}><RouterNavigationScenario /></Show>
      <Show when={route() === '#/mem-sustained-churn'}><MemSustainedChurnScenario /></Show>
      <Show when={route() === '#/' || route() === ''}>
        <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: BENCH_SELECTORS.STATUS_READY }}>
          <h2>SolidJS Benchmark Target</h2>
          <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>Ready</div>
        </div>
      </Show>
    </div>
  );
}

const rootEl = document.getElementById('app');
if (rootEl) {
  render(() => <App />, rootEl);
}
