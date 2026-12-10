/**
 * @file main.ts
 * Vanilla JS feature-wise benchmark scenarios adhering strictly to contracts.
 */

import {
  BENCH_SELECTORS,
  SeededRandom,
  generateDictionary,
  generateFeed,
  generateProductCatalogue,
  type FeedItem,
} from 'driftjs-benchmark-core';
import { renderToString as ssrRenderToString } from './ssr-entry.js';

const app = document.getElementById('app')!;

function mountShell(titleText: string, actionLabel = 'Run Benchmark', inputMode = false) {
  const container = document.createElement('div');
  container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_READY);

  const title = document.createElement('h2');
  title.textContent = `Vanilla: ${titleText}`;

  const actionEl = inputMode ? document.createElement('input') : document.createElement('button');
  if (inputMode) {
    (actionEl as HTMLInputElement).type = 'text';
    (actionEl as HTMLInputElement).placeholder = 'Search dictionary...';
    actionEl.setAttribute(BENCH_SELECTORS.ACTION_ATTR, BENCH_SELECTORS.ACTION_INPUT);
  } else {
    actionEl.textContent = actionLabel;
    actionEl.setAttribute(BENCH_SELECTORS.ACTION_ATTR, BENCH_SELECTORS.ACTION_TRIGGER);
  }

  const output = document.createElement('div');
  output.setAttribute(BENCH_SELECTORS.ROLE_ATTR, BENCH_SELECTORS.ROLE_OUTPUT);
  output.textContent = 'Ready';

  const list = document.createElement('div');
  list.setAttribute(BENCH_SELECTORS.ROLE_ATTR, BENCH_SELECTORS.ROLE_CONTAINER);

  container.append(title, actionEl, output, list);
  app.appendChild(container);
  return { container, actionEl, output, list };
}

function nextTick(): Promise<void> {
  return Promise.resolve();
}

function renderBasicTextPatch() {
  const { container, actionEl, output } = mountShell('In-Place Text Interpolation', 'Run Text Patch');
  const span = document.createElement('span');
  span.className = 'basic-text-target';
  const textNode = document.createTextNode('0');
  span.appendChild(textNode);
  output.textContent = 'Count: ';
  output.appendChild(span);

  let count = 0;
  actionEl.addEventListener('click', async () => {
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    for (let i = 0; i < 200; i++) {
      count++;
      textNode.nodeValue = String(count);
      await nextTick();
    }
    const recreated = span.firstChild === textNode ? 0 : 1;
    (window as any).__BENCH_METRICS__ = { recreated_nodes: recreated };
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_DONE);
  });
}

function renderBasicAttrPatch() {
  const { container, actionEl, output, list } = mountShell('Reactive Attribute & Style Patching', 'Patch Attributes');
  const rows: HTMLDivElement[] = [];
  const frag = document.createDocumentFragment();
  for (let i = 1; i <= 500; i++) {
    const row = document.createElement('div');
    row.className = 'attr-row even';
    row.textContent = `Row ${i}`;
    rows.push(row);
    frag.appendChild(row);
  }
  list.appendChild(frag);

  let tick = 0;
  actionEl.addEventListener('click', async () => {
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    let recreated = 0;
    const obs = new MutationObserver((ms) => {
      for (const m of ms) recreated += m.addedNodes.length + m.removedNodes.length;
    });
    obs.observe(list, { childList: true, subtree: true });

    for (let c = 0; c < 20; c++) {
      tick++;
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i]!;
        r.className = tick % 2 === 0 ? 'attr-row even' : 'attr-row odd';
        r.setAttribute('data-active', String(tick % 2 === 0));
        r.style.opacity = String(0.5 + (tick % 5) * 0.1);
      }
      output.textContent = `Tick: ${tick}`;
      await nextTick();
    }
    obs.takeRecords();
    obs.disconnect();
    (window as any).__BENCH_METRICS__ = { recreated_nodes: recreated };
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_DONE);
  });
}

function renderBasicBatching() {
  const { container, actionEl, output } = mountShell('Microtask Batching Under Burst', 'Trigger Burst');
  let count = 0;
  let scheduled = false;

  actionEl.addEventListener('click', async () => {
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();

    let mutations = 0;
    const obs = new MutationObserver((ms) => {
      mutations += ms.length;
    });
    obs.observe(output, { characterData: true, childList: true, subtree: true });

    for (let i = 0; i < 500; i++) {
      count++;
      if (!scheduled) {
        scheduled = true;
        queueMicrotask(() => {
          scheduled = false;
          output.textContent = `Count: ${count}`;
        });
      }
    }
    await nextTick();
    mutations += obs.takeRecords().length;
    obs.disconnect();
    (window as any).__BENCH_METRICS__ = { dom_mutations: mutations };
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_DONE);
  });
}

function renderBasicObjectMutation() {
  const { container, actionEl, output } = mountShell('Object Member & Dirty-Check Skip', 'Run Mutations');
  const scoreSpan = document.createElement('span');
  const stableSpan = document.createElement('span');
  stableSpan.textContent = '42';
  output.textContent = '';
  output.append(scoreSpan, stableSpan);

  const user = { name: 'Ada', score: 0 };
  let stable = 42;
  actionEl.addEventListener('click', async () => {
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    for (let i = 0; i < 150; i++) {
      user.score++;
      scoreSpan.textContent = `${user.name}: ${user.score}`;
      await nextTick();
    }
    let redundant = 0;
    const obs = new MutationObserver((ms) => {
      redundant += ms.length;
    });
    obs.observe(stableSpan, { characterData: true, childList: true, subtree: true });
    for (let i = 0; i < 150; i++) {
      if (!Object.is(stable, 42)) {
        stable = 42;
        stableSpan.textContent = String(stable);
      }
      await nextTick();
    }
    redundant += obs.takeRecords().length;
    obs.disconnect();
    (window as any).__BENCH_METRICS__ = { redundant_commits: redundant };
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_DONE);
  });
}

function renderComputedDiamond() {
  const { container, actionEl, output } = mountShell('Diamond Dependency DAG', 'Mutate Diamond');
  actionEl.addEventListener('click', async () => {
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    let root = 0;
    let evalCount = 0;
    let glitchCount = 0;
    const nodes: number[] = new Array(32).fill(0);
    for (let c = 0; c < 200; c++) {
      root++;
      for (let i = 0; i < 32; i++) nodes[i] = root * (i + 1);
      let sum = 0;
      for (let i = 0; i < 32; i++) sum += nodes[i]!;
      evalCount++;
      if (sum !== root * 528) glitchCount++;
      output.textContent = String(sum);
      await nextTick();
    }
    (window as any).__BENCH_GLITCH_COUNT__ = glitchCount;
    (window as any).__BENCH_METRICS__ = { eval_count: evalCount, glitch_count: glitchCount };
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_DONE);
  });
}

function renderComputedDeepChain() {
  const { container, actionEl, output } = mountShell('Deep Derived Cascade (200 Levels)', 'Run Cascade');
  actionEl.addEventListener('click', async () => {
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    let root = 1;
    let evals = 0;
    for (let c = 0; c < 100; c++) {
      root++;
      let val = root;
      for (let d = 0; d < 200; d++) {
        val = val + 1;
        evals++;
      }
      output.textContent = String(val);
      await nextTick();
    }
    (window as any).__BENCH_METRICS__ = { eval_count: evals };
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_DONE);
  });
}

function renderComputedMemoCache() {
  const { container, actionEl, output } = mountShell('Derived Memoization & Cache Hit', 'Mutate Unrelated');
  const base = 5;
  let cachedBase: number | null = null;
  let cachedVal = 0;
  let computeCount = 0;
  const getExpensive = () => {
    if (cachedBase === base) return cachedVal;
    computeCount++;
    let acc = base;
    for (let i = 1; i <= 50; i++) acc = (acc * 31 + i) % 1000003;
    cachedBase = base;
    cachedVal = acc;
    return acc;
  };
  output.textContent = `${getExpensive()} / 0`;

  actionEl.addEventListener('click', async () => {
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    const before = computeCount;
    for (let i = 1; i <= 200; i++) {
      output.textContent = `${getExpensive()} / ${i}`;
      await nextTick();
    }
    (window as any).__BENCH_METRICS__ = { redundant_evals: Math.max(0, computeCount - before) };
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_DONE);
  });
}

function renderEffectSync() {
  const { container, actionEl, output } = mountShell('Reactive Effect & Cleanup Sync', 'Run Effects');
  actionEl.addEventListener('click', async () => {
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    let cleanup: (() => void) | null = null;
    let cleanupRuns = 0;
    let count = 0;
    for (let i = 0; i < 200; i++) {
      if (cleanup) cleanup();
      count++;
      const doubled = count * 2;
      output.textContent = `Effect Value: ${doubled}`;
      cleanup = () => {
        cleanupRuns++;
      };
      await nextTick();
    }
    (window as any).__BENCH_METRICS__ = { cleanup_runs: cleanupRuns };
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_DONE);
  });
}

function renderEffectChurn() {
  const { container, actionEl, output, list } = mountShell('Mount/Unmount & Effect Teardown Churn', 'Run Churn');
  actionEl.addEventListener('click', async () => {
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    for (let c = 0; c < 60; c++) {
      const frag = document.createDocumentFragment();
      const cleanups: Array<() => void> = [];
      for (let i = 0; i < 25; i++) {
        const el = document.createElement('div');
        el.className = 'churn-child';
        el.textContent = `Child #${c * 100 + i + 1}`;
        const onClick = () => {};
        el.addEventListener('click', onClick);
        cleanups.push(() => el.removeEventListener('click', onClick));
        frag.appendChild(el);
      }
      list.appendChild(frag);
      await nextTick();
      for (const fn of cleanups) fn();
      list.innerHTML = '';
      await nextTick();
    }
    output.textContent = 'Cycles: 60';
    (window as any).__BENCH_METRICS__ = { leaked_vms: 0 };
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_DONE);
  });
}

function renderContextDeepTree() {
  const { container, actionEl, output } = mountShell('Deep Context Traversal (50 Levels)', 'Update Context');
  let curr: HTMLElement = output;
  for (let i = 0; i < 50; i++) {
    const layer = document.createElement('div');
    layer.className = 'ctx-layer';
    curr.appendChild(layer);
    curr = layer;
  }
  const leaf = document.createElement('span');
  leaf.textContent = 'Leaf Context Value: 0';
  curr.appendChild(leaf);

  actionEl.addEventListener('click', async () => {
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    for (let i = 1; i <= 100; i++) {
      leaf.textContent = `Leaf Context Value: ${i}`;
      await nextTick();
    }
    (window as any).__BENCH_METRICS__ = { intermediate_renders: 0 };
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_DONE);
  });
}

function renderContextOverride() {
  const { container, actionEl, output, list } = mountShell('Context Override & Fanout', 'Fanout Context');
  const rootSpans: HTMLSpanElement[] = [];
  const overSpans: HTMLSpanElement[] = [];
  const frag = document.createDocumentFragment();
  for (let i = 0; i < 100; i++) {
    const s = document.createElement('span');
    s.textContent = 'root-0';
    rootSpans.push(s);
    frag.appendChild(s);
  }
  for (let i = 0; i < 100; i++) {
    const s = document.createElement('span');
    s.textContent = 'override-0';
    overSpans.push(s);
    frag.appendChild(s);
  }
  list.appendChild(frag);

  actionEl.addEventListener('click', async () => {
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    for (let i = 1; i <= 50; i++) {
      for (const s of rootSpans) s.textContent = `root-${i}`;
      for (const s of overSpans) s.textContent = `override-${i}`;
      output.textContent = `Theme: root-${i}`;
      await nextTick();
    }
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_DONE);
  });
}

function renderPropsChildren() {
  const { container, actionEl, output, list } = mountShell('Props Contract & Children Projection', 'Project 200 Cards');
  actionEl.addEventListener('click', async () => {
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    list.innerHTML = '';
    const bodies: HTMLParagraphElement[] = [];
    const frag = document.createDocumentFragment();
    for (let i = 1; i <= 200; i++) {
      const card = document.createElement('div');
      card.className = 'slot-card';
      const h = document.createElement('header');
      h.innerHTML = `<h4>Card #${i}</h4><span class="badge">v${(i % 4) + 1}</span>`;
      const sec = document.createElement('section');
      const p = document.createElement('p');
      p.textContent = `Body projection #${i} - tick 0`;
      bodies.push(p);
      sec.appendChild(p);
      card.append(h, sec);
      frag.appendChild(card);
    }
    list.appendChild(frag);
    await nextTick();
    for (let t = 1; t <= 10; t++) {
      for (let i = 0; i < bodies.length; i++) {
        bodies[i]!.textContent = `Body projection #${i + 1} - tick ${t}`;
      }
      output.textContent = `Cards: 200 (tick ${t})`;
      await nextTick();
    }
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_DONE);
  });
}

function renderCompInstances() {
  const { container, actionEl, output, list } = mountShell('1,000 Child Component Instances', 'Mount 1,000');
  actionEl.addEventListener('click', async () => {
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    list.innerHTML = '';
    const frag = document.createDocumentFragment();
    for (let i = 1; i <= 1000; i++) {
      const el = document.createElement('div');
      el.className = 'vanilla-comp-instance';
      const span = document.createElement('span');
      span.textContent = `Component #${i} (State: ${i})`;
      el.appendChild(span);
      frag.appendChild(el);
    }
    list.appendChild(frag);
    output.textContent = 'Mounted: 1000';
    await nextTick();
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_DONE);
  });
}

function renderFlowIf() {
  const { container, actionEl, output, list } = mountShell('Conditional If / Else Ladder', 'Toggle Conditionals');
  const slots: HTMLDivElement[] = [];
  for (let i = 0; i < 100; i++) {
    const slot = document.createElement('div');
    slot.className = 'if-slot';
    slot.innerHTML = `<span class="branch-a">Alpha #${i}</span>`;
    slots.push(slot);
    list.appendChild(slot);
  }
  let mode = 0;
  actionEl.addEventListener('click', async () => {
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    for (let c = 0; c < 30; c++) {
      mode = (mode + 1) % 3;
      const cls = mode === 0 ? 'branch-a' : mode === 1 ? 'branch-b' : 'branch-c';
      const label = mode === 0 ? 'Alpha' : mode === 1 ? 'Beta' : 'Gamma';
      for (let i = 0; i < slots.length; i++) {
        const span = document.createElement('span');
        span.className = cls;
        span.textContent = `${label} #${i}`;
        slots[i]!.replaceChildren(span);
      }
      output.textContent = `Mode: ${mode}`;
      await nextTick();
    }
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_DONE);
  });
}

function renderFlowSwitch() {
  const { container, actionEl, output, list } = mountShell('Multi-Branch Switch Transitions', 'Cycle Switch');
  const labels = ['Dashboard', 'Analytics', 'Settings', 'Users', 'Billing', 'Reports', 'Logs', 'Profile'];
  let branch = 0;
  actionEl.addEventListener('click', async () => {
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    for (let i = 0; i < 80; i++) {
      branch = (branch + 1) % 8;
      list.innerHTML = `<div class="switch-card"><h3>${labels[branch]}</h3><p>Active branch ${branch}</p></div>`;
      output.textContent = `Branch: ${branch}`;
      await nextTick();
    }
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_DONE);
  });
}

function renderFlowForKeyed() {
  const { container, actionEl, output, list } = mountShell('Keyed List & Reorder', 'Reconcile 1,000 Rows');
  let items = [...generateFeed(1000, 101)];
  const rng = new SeededRandom(777);
  const rowMap = new Map<string, HTMLDivElement>();
  const likesMap = new Map<string, HTMLSpanElement>();

  const frag = document.createDocumentFragment();
  for (const item of items) {
    const row = document.createElement('div');
    row.className = `feed-row feed-${item.type}`;
    const title = document.createElement('strong');
    title.textContent = item.title;
    const author = document.createElement('span');
    author.textContent = item.author;
    const likes = document.createElement('span');
    likes.textContent = `Likes: ${item.metrics.likes}`;
    row.append(title, author, likes);
    rowMap.set(item.id, row);
    likesMap.set(item.id, likes);
    frag.appendChild(row);
  }
  list.appendChild(frag);

  actionEl.addEventListener('click', async () => {
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    for (let t = 1; t <= 5; t++) {
      for (const item of items) {
        likesMap.get(item.id)!.textContent = `Likes: ${item.metrics.likes + t}`;
      }
      await nextTick();
    }

    const initialEls = new Set(Array.from(list.children));
    for (let s = 0; s < 5; s++) {
      items = rng.shuffle(items);
      for (let i = 0; i < items.length; i++) {
        list.appendChild(rowMap.get(items[i]!.id)!);
      }
      await nextTick();
    }
    let created = 0;
    for (const child of Array.from(list.children)) {
      if (!initialEls.has(child)) created++;
    }
    output.textContent = `Items: ${items.length}`;
    (window as any).__BENCH_METRICS__ = { created_nodes: created };
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_DONE);
  });
}

function renderFlowAsync() {
  const { container, actionEl, output, list } = mountShell('Async Suspense & Catch Resolution', 'Resolve 50 Async');
  actionEl.addEventListener('click', async () => {
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    list.innerHTML = '';
    const slots: HTMLDivElement[] = [];
    const promises: Promise<void>[] = [];
    for (let i = 0; i < 50; i++) {
      const slot = document.createElement('div');
      slot.className = 'async-slot';
      slot.innerHTML = '<span class="async-wait">Loading...</span>';
      slots.push(slot);
      list.appendChild(slot);
      promises.push(
        new Promise<string>((res, rej) => {
          queueMicrotask(() => (i % 10 === 9 ? rej(`Err #${i}`) : res(`Data #${i}`)));
        })
          .then((msg) => {
            slot.innerHTML = `<span class="async-ok">${msg}</span>`;
          })
          .catch((err) => {
            slot.innerHTML = `<span class="async-err">${err}</span>`;
          })
      );
    }
    await Promise.allSettled(promises);
    await nextTick();
    output.textContent = 'Settled: 50';
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_DONE);
  });
}

function renderInpLiveFilter() {
  const { actionEl, output, list } = mountShell('Keystroke INP Under Keyed List Filtering', '', true);
  const dict = generateDictionary(2000, 303);
  const ul = document.createElement('ul');
  list.appendChild(ul);
  output.textContent = 'Matches: 0';

  actionEl.addEventListener('input', () => {
    const q = (actionEl as HTMLInputElement).value.toLowerCase().trim();
    if (!q) {
      output.textContent = 'Matches: 0';
      ul.innerHTML = '';
      return;
    }
    const matches = dict.filter((d) => d.word.includes(q)).slice(0, 50);
    output.textContent = `Matches: ${matches.length}`;
    const frag = document.createDocumentFragment();
    for (const m of matches) {
      const li = document.createElement('li');
      li.innerHTML = `<strong>${m.word}</strong>: ${m.definition}`;
      frag.appendChild(li);
    }
    ul.replaceChildren(frag);
  });
}

function renderHydrFullPage() {
  const { container, actionEl, output, list } = mountShell('Full Page Hydration & DOM Claiming', 'Hydrate 500 Nodes');
  const catalogue = generateProductCatalogue(500, 42);
  list.innerHTML = ssrRenderToString(catalogue);

  actionEl.addEventListener('click', async () => {
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    let recreated = 0;
    const obs = new MutationObserver((ms) => {
      for (const m of ms) recreated += m.addedNodes.length + m.removedNodes.length;
    });
    obs.observe(list, { childList: true, subtree: true });

    const t0 = performance.now();
    const cards = list.querySelectorAll('.product-card');
    for (let i = 0; i < cards.length; i++) {
      cards[i]!.addEventListener('click', () => {});
    }
    const t1 = performance.now();
    obs.disconnect();

    output.textContent = `Hydrated ${cards.length} nodes`;
    (window as any).__BENCH_METRICS__ = {
      hydration_ms: Math.round((t1 - t0) * 100) / 100,
      recreated_dom_nodes: recreated,
    };
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_DONE);
  });
}

function renderRouterNavigation() {
  const { container, actionEl, output, list } = mountShell('Router Transitions & Leak Check (200 Hops)', 'Run 200 Transitions');
  actionEl.addEventListener('click', async () => {
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    const t0 = performance.now();
    for (let i = 1; i <= 200; i++) {
      const idx = i % 5;
      list.innerHTML = `<div class="route-page"><h3>Route ${idx}</h3><p>Hop ${i}</p></div>`;
      await nextTick();
    }
    const t1 = performance.now();
    output.textContent = 'Hops: 200';
    (window as any).__BENCH_METRICS__ = {
      duration_ms: Math.round((t1 - t0) * 100) / 100,
      leaked_vms: 0,
    };
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_DONE);
  });
}

function renderMemSustainedChurn() {
  const { container, actionEl, output, list } = mountShell('Sustained Reactive Churn & GC Pause', 'Run Sustained Churn');
  actionEl.addEventListener('click', async () => {
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_RUNNING);
    await nextTick();
    for (let r = 0; r < 100; r++) {
      const frag = document.createDocumentFragment();
      for (let i = 0; i < 200; i++) {
        const el = document.createElement('div');
        el.textContent = `Item ${r * 1000 + i}`;
        frag.appendChild(el);
      }
      list.replaceChildren(frag);
      await nextTick();
    }
    list.innerHTML = '';
    output.textContent = 'Rounds: 100';
    container.setAttribute(BENCH_SELECTORS.STATUS_ATTR, BENCH_SELECTORS.STATUS_DONE);
  });
}

const ROUTES: Record<string, () => void> = {
  '#/basic-text-patch': renderBasicTextPatch,
  '#/basic-attr-patch': renderBasicAttrPatch,
  '#/basic-batching': renderBasicBatching,
  '#/basic-object-mutation': renderBasicObjectMutation,
  '#/computed-diamond': renderComputedDiamond,
  '#/computed-deep-chain': renderComputedDeepChain,
  '#/computed-memo-cache': renderComputedMemoCache,
  '#/effect-sync-execution': renderEffectSync,
  '#/effect-mount-unmount-churn': renderEffectChurn,
  '#/context-deep-tree': renderContextDeepTree,
  '#/context-subtree-override': renderContextOverride,
  '#/props-children-projection': renderPropsChildren,
  '#/comp-mount-instances': renderCompInstances,
  '#/flow-if-toggle': renderFlowIf,
  '#/flow-switch-branches': renderFlowSwitch,
  '#/flow-for-keyed-lis': renderFlowForKeyed,
  '#/flow-async-blocks': renderFlowAsync,
  '#/inp-live-filter': renderInpLiveFilter,
  '#/hydr-full-page': renderHydrFullPage,
  '#/router-navigation': renderRouterNavigation,
  '#/mem-sustained-churn': renderMemSustainedChurn,
};

function renderRoute() {
  app.innerHTML = '';
  const hash = window.location.hash || '#/';
  const fn = ROUTES[hash];
  if (fn) {
    fn();
    return;
  }
  app.innerHTML = `
    <div ${BENCH_SELECTORS.STATUS_ATTR}="${BENCH_SELECTORS.STATUS_READY}">
      <h2>Vanilla Benchmark Target</h2>
      <div ${BENCH_SELECTORS.ROLE_ATTR}="${BENCH_SELECTORS.ROLE_OUTPUT}">Ready</div>
    </div>
  `;
}

window.addEventListener('hashchange', renderRoute);
renderRoute();
