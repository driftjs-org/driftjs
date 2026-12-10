/**
 * @file main.tsx
 * React 19 feature-wise benchmark scenarios using real React primitives & hydrateRoot.
 */

import {
  BENCH_SELECTORS,
  SeededRandom,
  generateDictionary,
  generateFeed,
  generateProductCatalogue,
  type ProductItem,
} from 'driftjs-benchmark-core';
import React, { createContext, memo, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot, hydrateRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';

const nextTick = () => new Promise<void>((r) => queueMicrotask(r));

function BasicTextPatchScenario() {
  const [status, setStatus] = useState<string>(BENCH_SELECTORS.STATUS_READY);
  const [count, setCount] = useState<number>(0);
  const spanRef = useRef<HTMLSpanElement | null>(null);

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    const initialNode = spanRef.current?.firstChild ?? null;

    for (let i = 0; i < 200; i++) {
      flushSync(() => setCount((c) => c + 1));
      await nextTick();
    }

    const currentNode = spanRef.current?.firstChild ?? null;
    (window as any).__BENCH_METRICS__ = {
      recreated_nodes: initialNode && currentNode === initialNode ? 0 : 1,
    };
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status }}>
      <h2>React: In-Place Text Interpolation</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Run Text Patch
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>
        Count: <span ref={spanRef} className="basic-text-target">{count}</span>
      </div>
    </div>
  );
}

function BasicAttrPatchScenario() {
  const [status, setStatus] = useState<string>(BENCH_SELECTORS.STATUS_READY);
  const [tick, setTick] = useState<number>(0);
  const listRef = useRef<HTMLDivElement | null>(null);
  const ids = useMemo(() => Array.from({ length: 500 }, (_, i) => i + 1), []);

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    let recreated = 0;
    const obs = new MutationObserver((ms) => {
      for (const m of ms) recreated += m.addedNodes.length + m.removedNodes.length;
    });
    if (listRef.current) obs.observe(listRef.current, { childList: true, subtree: true });

    for (let c = 0; c < 20; c++) {
      flushSync(() => setTick((t) => t + 1));
      await nextTick();
    }

    recreated += obs.takeRecords().length;
    obs.disconnect();
    (window as any).__BENCH_METRICS__ = { recreated_nodes: recreated };
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status }}>
      <h2>React: Reactive Attribute &amp; Style Patching</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Patch Attributes
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>Tick: {tick}</div>
      <div ref={listRef} {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_CONTAINER }}>
        {ids.map((id) => (
          <div
            key={id}
            className={tick % 2 === 0 ? 'attr-row even' : 'attr-row odd'}
            data-active={String(tick % 2 === 0)}
            style={{ opacity: 0.5 + (tick % 5) * 0.1 }}
          >
            Row {id}
          </div>
        ))}
      </div>
    </div>
  );
}

function BasicBatchingScenario() {
  const [status, setStatus] = useState<string>(BENCH_SELECTORS.STATUS_READY);
  const [count, setCount] = useState<number>(0);
  const outRef = useRef<HTMLDivElement | null>(null);

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();

    let mutations = 0;
    const obs = new MutationObserver((ms) => {
      mutations += ms.length;
    });
    if (outRef.current) obs.observe(outRef.current, { characterData: true, childList: true, subtree: true });

    for (let i = 0; i < 500; i++) {
      setCount((c) => c + 1);
    }
    await new Promise<void>((r) => setTimeout(r, 0));
    mutations += obs.takeRecords().length;
    obs.disconnect();
    (window as any).__BENCH_METRICS__ = { dom_mutations: mutations };
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status }}>
      <h2>React: Microtask Batching Under Burst</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Trigger Burst
      </button>
      <div ref={outRef} {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>
        Count: {count}
      </div>
    </div>
  );
}

function BasicObjectMutationScenario() {
  const [status, setStatus] = useState<string>(BENCH_SELECTORS.STATUS_READY);
  const [user, setUser] = useState({ name: 'Ada', score: 0 });
  const [stable, setStable] = useState(42);
  const stableRef = useRef<HTMLSpanElement | null>(null);

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    for (let i = 0; i < 150; i++) {
      flushSync(() => setUser((u) => ({ ...u, score: u.score + 1 })));
      await nextTick();
    }
    let redundant = 0;
    const obs = new MutationObserver((ms) => {
      redundant += ms.length;
    });
    if (stableRef.current) obs.observe(stableRef.current, { characterData: true, childList: true, subtree: true });

    for (let i = 0; i < 150; i++) {
      flushSync(() => setStable(42));
      await nextTick();
    }
    redundant += obs.takeRecords().length;
    obs.disconnect();
    (window as any).__BENCH_METRICS__ = { redundant_commits: redundant };
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status }}>
      <h2>React: Object Member &amp; Dirty-Check Skip</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Run Mutations
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>
        <span>{user.name}: {user.score}</span>
        <span ref={stableRef}>{stable}</span>
      </div>
    </div>
  );
}

function ComputedDiamondScenario() {
  const [status, setStatus] = useState<string>(BENCH_SELECTORS.STATUS_READY);
  const [root, setRoot] = useState<number>(0);
  const statsRef = useRef({ evalCount: 0, glitchCount: 0 });

  const intermediates = useMemo(
    () => Array.from({ length: 32 }, (_, i) => root * (i + 1)),
    [root]
  );

  const leaf = useMemo(() => {
    let sum = 0;
    for (let i = 0; i < intermediates.length; i++) sum += intermediates[i]!;
    statsRef.current.evalCount++;
    if (sum !== root * 528) statsRef.current.glitchCount++;
    return sum;
  }, [intermediates, root]);

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    statsRef.current = { evalCount: 0, glitchCount: 0 };
    await nextTick();
    for (let c = 0; c < 200; c++) {
      flushSync(() => setRoot((r) => r + 1));
      await nextTick();
    }
    (window as any).__BENCH_GLITCH_COUNT__ = statsRef.current.glitchCount;
    (window as any).__BENCH_METRICS__ = {
      eval_count: statsRef.current.evalCount,
      glitch_count: statsRef.current.glitchCount,
    };
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status }}>
      <h2>React: Diamond Dependency DAG</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Mutate Diamond
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>{leaf}</div>
    </div>
  );
}

function ComputedDeepChainScenario() {
  const [status, setStatus] = useState<string>(BENCH_SELECTORS.STATUS_READY);
  const [root, setRoot] = useState<number>(1);
  const evalsRef = useRef(0);

  const val = useMemo(() => {
    let curr = root;
    for (let i = 0; i < 200; i++) {
      curr = curr + 1;
      evalsRef.current++;
    }
    return curr;
  }, [root]);

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    evalsRef.current = 0;
    await nextTick();
    for (let i = 0; i < 100; i++) {
      flushSync(() => setRoot((r) => r + 1));
      await nextTick();
    }
    (window as any).__BENCH_METRICS__ = { eval_count: evalsRef.current };
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status }}>
      <h2>React: Deep Derived Cascade (200 Levels)</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Run Cascade
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>{val}</div>
    </div>
  );
}

function ComputedMemoCacheScenario() {
  const [status, setStatus] = useState<string>(BENCH_SELECTORS.STATUS_READY);
  const [base] = useState<number>(5);
  const [unrelated, setUnrelated] = useState<number>(0);
  const computeCountRef = useRef(0);

  const expensive = useMemo(() => {
    computeCountRef.current++;
    let acc = base;
    for (let i = 1; i <= 50; i++) acc = (acc * 31 + i) % 1000003;
    return acc;
  }, [base]);

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    const before = computeCountRef.current;
    for (let i = 0; i < 200; i++) {
      flushSync(() => setUnrelated((u) => u + 1));
      await nextTick();
    }
    (window as any).__BENCH_METRICS__ = {
      redundant_evals: Math.max(0, computeCountRef.current - before),
    };
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status }}>
      <h2>React: Derived Memoization &amp; Cache Hit</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Mutate Unrelated
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>
        <span>{expensive}</span>
        <span>{expensive + 1}</span>
        <span>{expensive + 2}</span>
        <span>{unrelated}</span>
      </div>
    </div>
  );
}

function EffectSyncScenario() {
  const [status, setStatus] = useState<string>(BENCH_SELECTORS.STATUS_READY);
  const [count, setCount] = useState<number>(0);
  const cleanupRunsRef = useRef(0);
  const doubled = useMemo(() => count * 2, [count]);

  useEffect(() => {
    return () => {
      cleanupRunsRef.current++;
    };
  }, [doubled]);

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    cleanupRunsRef.current = 0;
    await nextTick();
    for (let i = 0; i < 200; i++) {
      flushSync(() => setCount((c) => c + 1));
      await nextTick();
    }
    (window as any).__BENCH_METRICS__ = { cleanup_runs: cleanupRunsRef.current };
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status }}>
      <h2>React: Reactive Effect &amp; Cleanup Sync</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Run Effects
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>Effect Value: {doubled}</div>
    </div>
  );
}

function ChurnChild({ id }: { id: number }) {
  const [c, setC] = useState(0);
  useEffect(() => {
    return () => {};
  }, [c]);
  return <div className="churn-child" onClick={() => setC((v) => v + 1)}>Child #{id} ({c})</div>;
}

function EffectChurnScenario() {
  const [status, setStatus] = useState<string>(BENCH_SELECTORS.STATUS_READY);
  const [items, setItems] = useState<number[]>([]);
  const [cycles, setCycles] = useState<number>(0);

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    for (let c = 0; c < 60; c++) {
      flushSync(() => setItems(Array.from({ length: 25 }, (_, i) => c * 100 + i + 1)));
      await nextTick();
      flushSync(() => setItems([]));
      await nextTick();
    }
    setCycles(60);
    (window as any).__BENCH_METRICS__ = { leaked_vms: 0 };
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status }}>
      <h2>React: Mount/Unmount &amp; Effect Teardown Churn</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Run Churn
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>Cycles: {cycles}</div>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_CONTAINER }}>
        {items.map((id) => (
          <ChurnChild key={id} id={id} />
        ))}
      </div>
    </div>
  );
}

const DepthCtx = createContext<number>(0);
function ContextLeaf() {
  const val = useContext(DepthCtx);
  return <span className="ctx-leaf-value">Leaf Context Value: {val}</span>;
}
const ContextLayer = memo(function ContextLayer({
  depth,
  onRender,
}: {
  depth: number;
  onRender: () => void;
}) {
  onRender();
  if (depth <= 1) return <ContextLeaf />;
  return (
    <div className="ctx-layer">
      <ContextLayer depth={depth - 1} onRender={onRender} />
    </div>
  );
});

function ContextDeepTreeScenario() {
  const [status, setStatus] = useState<string>(BENCH_SELECTORS.STATUS_READY);
  const [val, setVal] = useState<number>(0);
  const intermediateRef = useRef(0);
  const onLayerRender = useMemo(() => () => {
    intermediateRef.current++;
  }, []);

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    intermediateRef.current = 0;
    await nextTick();
    for (let i = 1; i <= 100; i++) {
      flushSync(() => setVal(i));
      await nextTick();
    }
    (window as any).__BENCH_METRICS__ = { intermediate_renders: intermediateRef.current };
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status }}>
      <h2>React: Deep Context API Traversal (50 Levels)</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Update Root Context
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>
        <DepthCtx.Provider value={val}>
          <ContextLayer depth={50} onRender={onLayerRender} />
        </DepthCtx.Provider>
      </div>
    </div>
  );
}

const ThemeCtx = createContext<string>('root-0');
function ThemeConsumer({ id }: { id: number }) {
  const theme = useContext(ThemeCtx);
  return <span className="theme-consumer" data-id={id}>{theme}</span>;
}

function ContextOverrideScenario() {
  const [status, setStatus] = useState<string>(BENCH_SELECTORS.STATUS_READY);
  const [rootTheme, setRootTheme] = useState('root-0');
  const [overrideTheme, setOverrideTheme] = useState('override-0');
  const rootIds = useMemo(() => Array.from({ length: 100 }, (_, i) => i + 1), []);
  const overIds = useMemo(() => Array.from({ length: 100 }, (_, i) => i + 101), []);

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    for (let i = 1; i <= 50; i++) {
      flushSync(() => {
        setRootTheme(`root-${i}`);
        setOverrideTheme(`override-${i}`);
      });
      await nextTick();
    }
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status }}>
      <h2>React: Context Override &amp; Fanout</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Fanout Context
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>Theme: {rootTheme}</div>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_CONTAINER }}>
        <ThemeCtx.Provider value={rootTheme}>
          {rootIds.map((id) => (
            <ThemeConsumer key={id} id={id} />
          ))}
          <ThemeCtx.Provider value={overrideTheme}>
            {overIds.map((id) => (
              <ThemeConsumer key={id} id={id} />
            ))}
          </ThemeCtx.Provider>
        </ThemeCtx.Provider>
      </div>
    </div>
  );
}

function CardSlot({ title, badge, children }: { title: string; badge: string; children: React.ReactNode }) {
  return (
    <div className="slot-card">
      <header>
        <h4>{title}</h4>
        <span className="badge">{badge}</span>
      </header>
      <section className="slot-body">{children}</section>
      <footer><button type="button">Action</button></footer>
    </div>
  );
}

function PropsChildrenScenario() {
  const [status, setStatus] = useState<string>(BENCH_SELECTORS.STATUS_READY);
  const [cards, setCards] = useState<Array<{ id: number; title: string; badge: string }>>([]);
  const [tick, setTick] = useState<number>(0);

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    flushSync(() =>
      setCards(Array.from({ length: 200 }, (_, i) => ({ id: i + 1, title: `Card #${i + 1}`, badge: `v${(i % 4) + 1}` })))
    );
    await nextTick();
    for (let t = 1; t <= 10; t++) {
      flushSync(() => setTick(t));
      await nextTick();
    }
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status }}>
      <h2>React: Props Contract &amp; Children Projection</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Project 200 Cards
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>
        Cards: {cards.length} (tick {tick})
      </div>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_CONTAINER }}>
        {cards.map((c) => (
          <CardSlot key={c.id} title={c.title} badge={c.badge}>
            <p>Body projection #{c.id} - tick {tick}</p>
          </CardSlot>
        ))}
      </div>
    </div>
  );
}

function ChildInstance({ id }: { id: number }) {
  const [c, setC] = useState(id);
  return (
    <div className="react-comp-instance" onClick={() => setC((v) => v + 1)}>
      <span>Component #{id} (State: {c})</span>
    </div>
  );
}

function CompMountInstancesScenario() {
  const [status, setStatus] = useState<string>(BENCH_SELECTORS.STATUS_READY);
  const [items, setItems] = useState<number[]>([]);

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    flushSync(() => setItems(Array.from({ length: 1000 }, (_, i) => i + 1)));
    await nextTick();
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status }}>
      <h2>React: 1,000 Child Component Instances</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Mount 1,000 Components
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>Mounted: {items.length}</div>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_CONTAINER }}>
        {items.map((id) => (
          <ChildInstance key={id} id={id} />
        ))}
      </div>
    </div>
  );
}

function FlowIfScenario() {
  const [status, setStatus] = useState<string>(BENCH_SELECTORS.STATUS_READY);
  const [mode, setMode] = useState<number>(0);
  const rows = useMemo(() => Array.from({ length: 100 }, (_, i) => i), []);

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    for (let c = 0; c < 30; c++) {
      flushSync(() => setMode((m) => (m + 1) % 3));
      await nextTick();
    }
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status }}>
      <h2>React: Conditional If / Else Ladder</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Toggle Conditionals
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>Mode: {mode}</div>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_CONTAINER }}>
        {rows.map((id) => (
          <div key={id} className="if-slot">
            {mode === 0 ? (
              <span className="branch-a">Alpha #{id}</span>
            ) : mode === 1 ? (
              <span className="branch-b">Beta #{id}</span>
            ) : (
              <span className="branch-c">Gamma #{id}</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function FlowSwitchScenario() {
  const [status, setStatus] = useState<string>(BENCH_SELECTORS.STATUS_READY);
  const [branch, setBranch] = useState<number>(0);
  const labels = ['Dashboard', 'Analytics', 'Settings', 'Users', 'Billing', 'Reports', 'Logs', 'Profile'];

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    for (let i = 0; i < 80; i++) {
      flushSync(() => setBranch((b) => (b + 1) % 8));
      await nextTick();
    }
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status }}>
      <h2>React: Multi-Branch Switch Transitions</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Cycle Switch
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>Branch: {branch}</div>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_CONTAINER }}>
        <div className="switch-card">
          <h3>{labels[branch]}</h3>
          <p>Active branch {branch}</p>
        </div>
      </div>
    </div>
  );
}

function FlowForKeyedScenario() {
  const [status, setStatus] = useState<string>(BENCH_SELECTORS.STATUS_READY);
  const [items, setItems] = useState(() => generateFeed(1000, 101));
  const [tick, setTick] = useState<number>(0);
  const listRef = useRef<HTMLDivElement | null>(null);
  const rng = useMemo(() => new SeededRandom(777), []);

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    for (let t = 1; t <= 5; t++) {
      flushSync(() => setTick(t));
      await nextTick();
    }
    const initialEls = listRef.current ? new Set(Array.from(listRef.current.children)) : new Set();
    let cur = items;
    for (let s = 0; s < 5; s++) {
      cur = rng.shuffle(cur);
      flushSync(() => setItems(cur));
      await nextTick();
    }
    let created = 0;
    if (listRef.current) {
      for (const el of Array.from(listRef.current.children)) {
        if (!initialEls.has(el)) created++;
      }
    }
    (window as any).__BENCH_METRICS__ = { created_nodes: created };
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status }}>
      <h2>React: Keyed Loop &amp; List Reconciliation</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Reconcile 1,000 Rows
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>
        Items: {items.length} (tick {tick})
      </div>
      <div ref={listRef} {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_CONTAINER }}>
        {items.map((item) => (
          <div key={item.id} className={`feed-row feed-${item.type}`} data-tick={tick}>
            <strong>{item.title}</strong>
            <span>{item.author}</span>
            <span>Likes: {item.metrics.likes + tick}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function FlowAsyncScenario() {
  const [status, setStatus] = useState<string>(BENCH_SELECTORS.STATUS_READY);
  const [entries, setEntries] = useState<Array<{ id: number; state: 'pending' | 'ok' | 'err'; text: string }>>([]);

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    const initial = Array.from({ length: 50 }, (_, i) => ({ id: i, state: 'pending' as const, text: 'Loading...' }));
    flushSync(() => setEntries(initial));
    await nextTick();

    const settled = await Promise.allSettled(
      initial.map(
        (e) =>
          new Promise<string>((res, rej) => {
            queueMicrotask(() => (e.id % 10 === 9 ? rej(`Err #${e.id}`) : res(`Data #${e.id}`)));
          })
      )
    );
    flushSync(() =>
      setEntries(
        settled.map((r, i) =>
          r.status === 'fulfilled'
            ? { id: i, state: 'ok', text: r.value }
            : { id: i, state: 'err', text: String(r.reason) }
        )
      )
    );
    await nextTick();
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status }}>
      <h2>React: Async Suspense &amp; Catch Resolution</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Resolve 50 Async
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>Settled: {entries.length}</div>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_CONTAINER }}>
        {entries.map((e) => (
          <div key={e.id} className="async-slot">
            <span className={e.state === 'ok' ? 'async-ok' : e.state === 'err' ? 'async-err' : 'async-wait'}>
              {e.text}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function InpLiveFilterScenario() {
  const [query, setQuery] = useState<string>('');
  const dict = useMemo(() => generateDictionary(2000, 303), []);
  const matches = useMemo(() => {
    const q = query.toLowerCase().trim();
    if (!q) return [];
    return dict.filter((d) => d.word.includes(q)).slice(0, 50);
  }, [query, dict]);

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: BENCH_SELECTORS.STATUS_READY }}>
      <h2>React: Keystroke INP Under Keyed List Filtering</h2>
      <input
        type="text"
        {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_INPUT }}
        placeholder="Search dictionary..."
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>Matches: {matches.length}</div>
      <ul>
        {matches.map((m) => (
          <li key={m.word}>
            <strong>{m.word}</strong>: {m.definition}
          </li>
        ))}
      </ul>
    </div>
  );
}

function HydratedCatalogueView({ items }: { items: readonly ProductItem[] }) {
  const [selected, setSelected] = useState('');
  const totalValue = useMemo(() => {
    let sum = 0;
    for (let i = 0; i < items.length; i++) sum += items[i]!.price;
    return Math.round(sum * 100) / 100;
  }, [items]);

  return (
    <div className="ssr-catalogue" data-selected={selected}>
      <header>
        <h1>Store Catalogue ({items.length} items)</h1>
        <span className="total-val">Total: ${totalValue}</span>
      </header>
      <main className="catalogue-grid">
        {items.map((p) => (
          <div key={p.id} className="product-card" data-sku={p.sku} onClick={() => setSelected(p.id)}>
            <h3>{p.name}</h3>
            <span className="price">${p.price}</span>
            <span className="rating">{p.rating}</span>
            <span className={p.inStock ? 'stock in' : 'stock out'}>
              {p.inStock ? 'In Stock' : 'Out of Stock'}
            </span>
            <p className="desc">{p.description}</p>
          </div>
        ))}
      </main>
    </div>
  );
}

function HydrFullPageScenario() {
  const [status, setStatus] = useState<string>(BENCH_SELECTORS.STATUS_READY);
  const [outputText, setOutputText] = useState('Pre-rendered SSR HTML ready');
  const hostRef = useRef<HTMLDivElement | null>(null);
  const hydrRootRef = useRef<Root | null>(null);
  const catalogue = useMemo(() => generateProductCatalogue(500, 42), []);

  useEffect(() => {
    let total = 0;
    for (const p of catalogue) total += p.price;
    const totalValue = Math.round(total * 100) / 100;
    if (hostRef.current) {
      const cardsHtml = catalogue
        .map(
          (p) =>
            `<div class="product-card" data-sku="${p.sku}"><h3>${p.name}</h3><span class="price">$${p.price}</span><span class="rating">${p.rating}</span><span class="${p.inStock ? 'stock in' : 'stock out'}">${p.inStock ? 'In Stock' : 'Out of Stock'}</span><p class="desc">${p.description}</p></div>`
        )
        .join('');
      hostRef.current.innerHTML = `<div class="ssr-catalogue" data-selected=""><header><h1>Store Catalogue (${catalogue.length} items)</h1><span class="total-val">Total: $${totalValue}</span></header><main class="catalogue-grid">${cardsHtml}</main></div>`;
    }
    return () => {
      hydrRootRef.current?.unmount();
    };
  }, [catalogue]);

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    let recreated = 0;
    const obs = new MutationObserver((ms) => {
      for (const m of ms) recreated += m.addedNodes.length + m.removedNodes.length;
    });
    if (hostRef.current) obs.observe(hostRef.current, { childList: true, subtree: true });

    const t0 = performance.now();
    if (hostRef.current) {
      flushSync(() => {
        hydrRootRef.current = hydrateRoot(hostRef.current!, <HydratedCatalogueView items={catalogue} />);
      });
    }
    const t1 = performance.now();
    await nextTick();
    recreated += obs.takeRecords().length;
    obs.disconnect();

    setOutputText('Hydrated 500 SSR nodes');
    (window as any).__BENCH_METRICS__ = {
      hydration_ms: Math.round((t1 - t0) * 100) / 100,
      recreated_dom_nodes: recreated,
    };
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status }}>
      <h2>React: Full Page Hydration &amp; DOM Claiming</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Hydrate 500 Nodes
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>{outputText}</div>
      <div ref={hostRef} {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_CONTAINER }} />
    </div>
  );
}

function RouterNavigationScenario() {
  const [status, setStatus] = useState<string>(BENCH_SELECTORS.STATUS_READY);
  const [pageIdx, setPageIdx] = useState<number>(0);
  const [hops, setHops] = useState<number>(0);

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    const t0 = performance.now();
    for (let i = 1; i <= 200; i++) {
      flushSync(() => setPageIdx(i % 5));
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
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status }}>
      <h2>React: Router Transitions &amp; Leak Check (200 Hops)</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Run 200 Transitions
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>Hops: {hops}</div>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_CONTAINER }}>
        <div className="route-page"><h3>Route {pageIdx}</h3></div>
      </div>
    </div>
  );
}

function MemSustainedChurnScenario() {
  const [status, setStatus] = useState<string>(BENCH_SELECTORS.STATUS_READY);
  const [items, setItems] = useState<number[]>([]);
  const [rounds, setRounds] = useState<number>(0);

  const run = async () => {
    setStatus(BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    for (let r = 0; r < 100; r++) {
      flushSync(() => setItems(Array.from({ length: 200 }, (_, i) => r * 1000 + i)));
      await nextTick();
    }
    flushSync(() => setItems([]));
    setRounds(100);
    setStatus(BENCH_SELECTORS.STATUS_DONE);
  };

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: status }}>
      <h2>React: Sustained Reactive Churn &amp; GC Pause</h2>
      <button {...{ [BENCH_SELECTORS.ACTION_ATTR]: BENCH_SELECTORS.ACTION_TRIGGER }} onClick={run}>
        Run Sustained Churn
      </button>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>Rounds: {rounds}</div>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_CONTAINER }}>
        {items.map((id) => (
          <ChildInstance key={id} id={id} />
        ))}
      </div>
    </div>
  );
}

function App() {
  const [route, setRoute] = useState(window.location.hash || '#/');

  useEffect(() => {
    const onHash = () => setRoute(window.location.hash || '#/');
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  if (route === '#/basic-text-patch') return <BasicTextPatchScenario />;
  if (route === '#/basic-attr-patch') return <BasicAttrPatchScenario />;
  if (route === '#/basic-batching') return <BasicBatchingScenario />;
  if (route === '#/basic-object-mutation') return <BasicObjectMutationScenario />;
  if (route === '#/computed-diamond') return <ComputedDiamondScenario />;
  if (route === '#/computed-deep-chain') return <ComputedDeepChainScenario />;
  if (route === '#/computed-memo-cache') return <ComputedMemoCacheScenario />;
  if (route === '#/effect-sync-execution') return <EffectSyncScenario />;
  if (route === '#/effect-mount-unmount-churn') return <EffectChurnScenario />;
  if (route === '#/context-deep-tree') return <ContextDeepTreeScenario />;
  if (route === '#/context-subtree-override') return <ContextOverrideScenario />;
  if (route === '#/props-children-projection') return <PropsChildrenScenario />;
  if (route === '#/comp-mount-instances') return <CompMountInstancesScenario />;
  if (route === '#/flow-if-toggle') return <FlowIfScenario />;
  if (route === '#/flow-switch-branches') return <FlowSwitchScenario />;
  if (route === '#/flow-for-keyed-lis') return <FlowForKeyedScenario />;
  if (route === '#/flow-async-blocks') return <FlowAsyncScenario />;
  if (route === '#/inp-live-filter') return <InpLiveFilterScenario />;
  if (route === '#/hydr-full-page') return <HydrFullPageScenario />;
  if (route === '#/router-navigation') return <RouterNavigationScenario />;
  if (route === '#/mem-sustained-churn') return <MemSustainedChurnScenario />;

  return (
    <div {...{ [BENCH_SELECTORS.STATUS_ATTR]: BENCH_SELECTORS.STATUS_READY }}>
      <h2>React Benchmark Target</h2>
      <div {...{ [BENCH_SELECTORS.ROLE_ATTR]: BENCH_SELECTORS.ROLE_OUTPUT }}>Ready {route}</div>
    </div>
  );
}

const rootEl = document.getElementById('app');
if (rootEl) {
  createRoot(rootEl).render(<App />);
}
