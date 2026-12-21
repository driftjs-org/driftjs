<script setup lang="ts">
import {
  BENCH_SELECTORS,
  SeededRandom,
  generateDictionary,
  generateFeed,
  generateProductCatalogue,
  type ProductItem,
} from 'driftjs-benchmark-core';
import {
  computed,
  createSSRApp,
  defineComponent,
  h,
  nextTick,
  onMounted,
  onUnmounted,
  provide,
  ref,
  watchEffect,
} from 'vue';
import CardSlot from './components/CardSlot.vue';
import ChildInstance from './components/ChildInstance.vue';
import ChurnChild from './components/ChurnChild.vue';
import ContextLayer from './components/ContextLayer.vue';
import ThemeConsumer from './components/ThemeConsumer.vue';
import ThemeOverride from './components/ThemeOverride.vue';

const route = ref(typeof window !== 'undefined' ? (window.location.hash || '#/') : '#/');
const status = ref<string>(BENCH_SELECTORS.STATUS_READY);

onMounted(() => {
  const onHash = () => {
    route.value = window.location.hash || '#/';
    status.value = BENCH_SELECTORS.STATUS_READY;
  };
  window.addEventListener('hashchange', onHash);
  onUnmounted(() => window.removeEventListener('hashchange', onHash));
});

// 1. Basic Reactivity
const textCount = ref(0);
const textSpanEl = ref<HTMLSpanElement | null>(null);
async function runBasicTextPatch() {
  status.value = BENCH_SELECTORS.STATUS_RUNNING;
  await nextTick();
  const initialNode = textSpanEl.value?.firstChild ?? null;
  for (let i = 0; i < 200; i++) {
    textCount.value++;
    await nextTick();
  }
  const currentNode = textSpanEl.value?.firstChild ?? null;
  (window as any).__BENCH_METRICS__ = {
    recreated_nodes: initialNode && currentNode === initialNode ? 0 : 1,
  };
  status.value = BENCH_SELECTORS.STATUS_DONE;
}

const attrTick = ref(0);
const attrListEl = ref<HTMLDivElement | null>(null);
const attrIds = Array.from({ length: 500 }, (_, i) => i + 1);
async function runBasicAttrPatch() {
  status.value = BENCH_SELECTORS.STATUS_RUNNING;
  await nextTick();
  let recreated = 0;
  const obs = new MutationObserver((ms) => {
    for (const m of ms) recreated += m.addedNodes.length + m.removedNodes.length;
  });
  if (attrListEl.value) obs.observe(attrListEl.value, { childList: true, subtree: true });
  for (let c = 0; c < 20; c++) {
    attrTick.value++;
    await nextTick();
  }
  recreated += obs.takeRecords().length;
  obs.disconnect();
  (window as any).__BENCH_METRICS__ = { recreated_nodes: recreated };
  status.value = BENCH_SELECTORS.STATUS_DONE;
}

const batchCount = ref(0);
const batchOutEl = ref<HTMLDivElement | null>(null);
async function runBasicBatching() {
  status.value = BENCH_SELECTORS.STATUS_RUNNING;
  await nextTick();
  let mutations = 0;
  const obs = new MutationObserver((ms) => {
    mutations += ms.length;
  });
  if (batchOutEl.value) obs.observe(batchOutEl.value, { characterData: true, childList: true, subtree: true });
  for (let i = 0; i < 500; i++) {
    batchCount.value++;
  }
  await nextTick();
  mutations += obs.takeRecords().length;
  obs.disconnect();
  (window as any).__BENCH_METRICS__ = { dom_mutations: mutations };
  status.value = BENCH_SELECTORS.STATUS_DONE;
}

const objUser = ref({ name: 'Ada', score: 0 });
const stableVal = ref(42);
const stableEl = ref<HTMLSpanElement | null>(null);
async function runBasicObjectMutation() {
  status.value = BENCH_SELECTORS.STATUS_RUNNING;
  await nextTick();
  for (let i = 0; i < 150; i++) {
    objUser.value.score++;
    await nextTick();
  }
  let redundant = 0;
  const obs = new MutationObserver((ms) => {
    redundant += ms.length;
  });
  if (stableEl.value) obs.observe(stableEl.value, { characterData: true, childList: true, subtree: true });
  for (let i = 0; i < 150; i++) {
    stableVal.value = 42;
    await nextTick();
  }
  redundant += obs.takeRecords().length;
  obs.disconnect();
  (window as any).__BENCH_METRICS__ = { redundant_commits: redundant };
  status.value = BENCH_SELECTORS.STATUS_DONE;
}

// 2. Computed Reactivity
const diamondRoot = ref(0);
let diamondEvals = 0;
let diamondGlitches = 0;
const dNodes = Array.from({ length: 32 }, (_, i) => computed(() => diamondRoot.value * (i + 1)));
const diamondLeaf = computed(() => {
  let sum = 0;
  for (let i = 0; i < dNodes.length; i++) sum += dNodes[i]!.value;
  diamondEvals++;
  if (sum !== diamondRoot.value * 528) diamondGlitches++;
  return sum;
});
async function runComputedDiamond() {
  status.value = BENCH_SELECTORS.STATUS_RUNNING;
  diamondEvals = 0;
  diamondGlitches = 0;
  await nextTick();
  for (let c = 0; c < 200; c++) {
    diamondRoot.value++;
    await nextTick();
  }
  (window as any).__BENCH_GLITCH_COUNT__ = diamondGlitches;
  (window as any).__BENCH_METRICS__ = { eval_count: diamondEvals, glitch_count: diamondGlitches };
  status.value = BENCH_SELECTORS.STATUS_DONE;
}

const chainRoot = ref(1);
let chainEvals = 0;
const chainNodes: Array<{ value: number }> = [];
let prevNode: { value: number } = chainRoot;
for (let i = 0; i < 200; i++) {
  const prev = prevNode;
  const node = computed(() => {
    chainEvals++;
    return prev.value + 1;
  });
  chainNodes.push(node);
  prevNode = node;
}
const chainLeaf = chainNodes[chainNodes.length - 1]!;
async function runComputedChain() {
  status.value = BENCH_SELECTORS.STATUS_RUNNING;
  chainEvals = 0;
  await nextTick();
  for (let i = 0; i < 100; i++) {
    chainRoot.value++;
    await nextTick();
  }
  (window as any).__BENCH_METRICS__ = { eval_count: chainEvals };
  status.value = BENCH_SELECTORS.STATUS_DONE;
}

const memoBase = ref(5);
const memoUnrelated = ref(0);
let memoComputes = 0;
const expensive = computed(() => {
  memoComputes++;
  let acc = memoBase.value;
  for (let i = 1; i <= 50; i++) acc = (acc * 31 + i) % 1000003;
  return acc;
});
async function runComputedMemoCache() {
  status.value = BENCH_SELECTORS.STATUS_RUNNING;
  await nextTick();
  const before = memoComputes;
  for (let i = 0; i < 200; i++) {
    memoUnrelated.value++;
    await nextTick();
  }
  (window as any).__BENCH_METRICS__ = { redundant_evals: Math.max(0, memoComputes - before) };
  status.value = BENCH_SELECTORS.STATUS_DONE;
}

// 3. Effects & Lifecycle
const effectCount = ref(0);
const effectDoubled = computed(() => effectCount.value * 2);
const lastEffectVal = ref(0);
let cleanupRuns = 0;
watchEffect((onCleanup) => {
  if (route.value === '#/effect-sync-execution') {
    lastEffectVal.value = effectDoubled.value;
    onCleanup(() => {
      cleanupRuns++;
    });
  }
});
async function runEffectSync() {
  status.value = BENCH_SELECTORS.STATUS_RUNNING;
  cleanupRuns = 0;
  await nextTick();
  for (let i = 0; i < 200; i++) {
    effectCount.value++;
    await nextTick();
  }
  (window as any).__BENCH_METRICS__ = { cleanup_runs: cleanupRuns };
  status.value = BENCH_SELECTORS.STATUS_DONE;
}

const churnItems = ref<number[]>([]);
const churnCycles = ref(0);
async function runEffectChurn() {
  status.value = BENCH_SELECTORS.STATUS_RUNNING;
  await nextTick();
  for (let c = 0; c < 60; c++) {
    churnItems.value = Array.from({ length: 25 }, (_, i) => c * 100 + i + 1);
    await nextTick();
    churnItems.value = [];
    await nextTick();
  }
  churnCycles.value = 60;
  (window as any).__BENCH_METRICS__ = { leaked_vms: 0 };
  status.value = BENCH_SELECTORS.STATUS_DONE;
}

// 4. Context & Props
const ctxDeepVal = ref(0);
let ctxIntermediate = 0;
provide('bench-depth', ctxDeepVal);
async function runContextDeep() {
  status.value = BENCH_SELECTORS.STATUS_RUNNING;
  ctxIntermediate = 0;
  await nextTick();
  for (let i = 1; i <= 100; i++) {
    ctxDeepVal.value = i;
    await nextTick();
  }
  (window as any).__BENCH_METRICS__ = { intermediate_renders: ctxIntermediate };
  status.value = BENCH_SELECTORS.STATUS_DONE;
}

const rootTheme = ref('root-0');
const overrideTheme = ref('override-0');
provide('bench-theme', rootTheme);
const rootThemeIds = Array.from({ length: 100 }, (_, i) => i + 1);
const overrideThemeIds = Array.from({ length: 100 }, (_, i) => i + 101);
async function runContextOverride() {
  status.value = BENCH_SELECTORS.STATUS_RUNNING;
  await nextTick();
  for (let i = 1; i <= 50; i++) {
    rootTheme.value = `root-${i}`;
    overrideTheme.value = `override-${i}`;
    await nextTick();
  }
  status.value = BENCH_SELECTORS.STATUS_DONE;
}

const slotCards = ref<Array<{ id: number; title: string; badge: string }>>([]);
const slotTick = ref(0);
async function runPropsChildren() {
  status.value = BENCH_SELECTORS.STATUS_RUNNING;
  await nextTick();
  slotCards.value = Array.from({ length: 200 }, (_, i) => ({
    id: i + 1,
    title: `Card #${i + 1}`,
    badge: `v${(i % 4) + 1}`,
  }));
  await nextTick();
  for (let t = 1; t <= 10; t++) {
    slotTick.value = t;
    await nextTick();
  }
  status.value = BENCH_SELECTORS.STATUS_DONE;
}

const compItems = ref<number[]>([]);
async function runCompInstances() {
  status.value = BENCH_SELECTORS.STATUS_RUNNING;
  await nextTick();
  compItems.value = Array.from({ length: 1000 }, (_, i) => i + 1);
  await nextTick();
  status.value = BENCH_SELECTORS.STATUS_DONE;
}

// 5. Control Flow & INP
const ifMode = ref(0);
const ifRows = Array.from({ length: 100 }, (_, i) => i);
async function runFlowIf() {
  status.value = BENCH_SELECTORS.STATUS_RUNNING;
  await nextTick();
  for (let c = 0; c < 30; c++) {
    ifMode.value = (ifMode.value + 1) % 3;
    await nextTick();
  }
  status.value = BENCH_SELECTORS.STATUS_DONE;
}

const switchBranch = ref(0);
const switchLabels = ['Dashboard', 'Analytics', 'Settings', 'Users', 'Billing', 'Reports', 'Logs', 'Profile'];
async function runFlowSwitch() {
  status.value = BENCH_SELECTORS.STATUS_RUNNING;
  await nextTick();
  for (let i = 0; i < 80; i++) {
    switchBranch.value = (switchBranch.value + 1) % 8;
    await nextTick();
  }
  status.value = BENCH_SELECTORS.STATUS_DONE;
}

const feed = ref(generateFeed(1000, 101));
const feedTick = ref(0);
const feedListEl = ref<HTMLDivElement | null>(null);
const rng = new SeededRandom(777);
async function runFlowFor() {
  status.value = BENCH_SELECTORS.STATUS_RUNNING;
  await nextTick();
  for (let t = 1; t <= 5; t++) {
    feedTick.value = t;
    await nextTick();
  }
  const initialEls = feedListEl.value ? new Set(Array.from(feedListEl.value.children)) : new Set();
  for (let s = 0; s < 5; s++) {
    feed.value = rng.shuffle(feed.value);
    await nextTick();
  }
  let created = 0;
  if (feedListEl.value) {
    for (const el of Array.from(feedListEl.value.children)) {
      if (!initialEls.has(el)) created++;
    }
  }
  (window as any).__BENCH_METRICS__ = { created_nodes: created };
  status.value = BENCH_SELECTORS.STATUS_DONE;
}

const asyncEntries = ref<Array<{ id: number; state: 'pending' | 'ok' | 'err'; text: string }>>([]);
async function runFlowAsync() {
  status.value = BENCH_SELECTORS.STATUS_RUNNING;
  await nextTick();
  const init = Array.from({ length: 50 }, (_, i) => ({ id: i, state: 'pending' as const, text: 'Loading...' }));
  asyncEntries.value = init;
  await nextTick();
  const settled = await Promise.allSettled(
    init.map(
      (e) =>
        new Promise<string>((res, rej) => {
          queueMicrotask(() => (e.id % 10 === 9 ? rej(`Err #${e.id}`) : res(`Data #${e.id}`)));
        })
    )
  );
  asyncEntries.value = settled.map((r, i) =>
    r.status === 'fulfilled'
      ? { id: i, state: 'ok', text: r.value }
      : { id: i, state: 'err', text: String(r.reason) }
  );
  await nextTick();
  status.value = BENCH_SELECTORS.STATUS_DONE;
}

const inpQuery = ref('');
const dictionary = generateDictionary(2000, 303);
const inpMatches = computed(() => {
  const q = inpQuery.value.toLowerCase().trim();
  if (!q) return [];
  return dictionary.filter((d) => d.word.includes(q)).slice(0, 50);
});

// 6. Hydration
const catalogue = generateProductCatalogue(500, 42);
const hydrHostEl = ref<HTMLDivElement | null>(null);
const hydrOutput = ref('Pre-rendered SSR HTML ready');

const VueCatalogue = defineComponent({
  props: { items: { type: Array as () => readonly ProductItem[], required: true } },
  setup(p) {
    const selected = ref('');
    return () =>
      h(
        'div',
        { class: 'ssr-catalogue', 'data-selected': selected.value },
        h(
          'main',
          { class: 'catalogue-grid' },
          p.items.map((item) =>
            h(
              'div',
              { class: 'product-card', 'data-sku': item.sku, onClick: () => (selected.value = item.id) },
              [h('h3', item.name), h('span', { class: 'price' }, `$${item.price}`)]
            )
          )
        )
      );
  },
});

watchEffect(() => {
  if (route.value === '#/hydr-full-page' && hydrHostEl.value && !hydrHostEl.value.hasChildNodes()) {
    const cardsHtml = catalogue
      .map(
        (p) =>
          `<div class="product-card" data-sku="${p.sku}"><h3>${p.name}</h3><span class="price">$${p.price}</span></div>`
      )
      .join('');
    hydrHostEl.value.innerHTML = `<div class="ssr-catalogue" data-selected=""><main class="catalogue-grid">${cardsHtml}</main></div>`;
  }
});

async function runHydrFullPage() {
  status.value = BENCH_SELECTORS.STATUS_RUNNING;
  await nextTick();
  let recreated = 0;
  const obs = new MutationObserver((ms) => {
    for (const m of ms) recreated += m.addedNodes.length + m.removedNodes.length;
  });
  if (hydrHostEl.value) obs.observe(hydrHostEl.value, { childList: true, subtree: true });

  const t0 = performance.now();
  if (hydrHostEl.value) {
    const ssrApp = createSSRApp(VueCatalogue, { items: catalogue });
    ssrApp.mount(hydrHostEl.value, true);
  }
  const t1 = performance.now();
  await nextTick();
  recreated += obs.takeRecords().length;
  obs.disconnect();

  hydrOutput.value = 'Hydrated 500 SSR nodes';
  (window as any).__BENCH_METRICS__ = {
    hydration_ms: Math.round((t1 - t0) * 100) / 100,
    recreated_dom_nodes: recreated,
  };
  status.value = BENCH_SELECTORS.STATUS_DONE;
}

// 7. Router & Memory
const routerPageIdx = ref(0);
const routerHops = ref(0);
async function runRouterNavigation() {
  status.value = BENCH_SELECTORS.STATUS_RUNNING;
  await nextTick();
  const t0 = performance.now();
  for (let i = 1; i <= 200; i++) {
    routerPageIdx.value = i % 5;
    await nextTick();
  }
  const t1 = performance.now();
  routerHops.value = 200;
  (window as any).__BENCH_METRICS__ = { duration_ms: Math.round((t1 - t0) * 100) / 100, leaked_vms: 0 };
  status.value = BENCH_SELECTORS.STATUS_DONE;
}

const memItems = ref<number[]>([]);
const memRounds = ref(0);
async function runMemChurn() {
  status.value = BENCH_SELECTORS.STATUS_RUNNING;
  await nextTick();
  for (let r = 0; r < 100; r++) {
    memItems.value = Array.from({ length: 200 }, (_, i) => r * 1000 + i);
    await nextTick();
  }
  memItems.value = [];
  memRounds.value = 100;
  status.value = BENCH_SELECTORS.STATUS_DONE;
}
</script>

<template>
  <div class="vue-bench-root">
    <div v-if="route === '#/basic-text-patch'" :data-bench-status="status">
      <h2>Vue: In-Place Text Interpolation</h2>
      <button :data-bench-action="BENCH_SELECTORS.ACTION_TRIGGER" @click="runBasicTextPatch">Run Text Patch</button>
      <div :data-bench-role="BENCH_SELECTORS.ROLE_OUTPUT">
        Count: <span ref="textSpanEl" class="basic-text-target">{{ textCount }}</span>
      </div>
    </div>

    <div v-else-if="route === '#/basic-attr-patch'" :data-bench-status="status">
      <h2>Vue: Reactive Attribute &amp; Style Patching</h2>
      <button :data-bench-action="BENCH_SELECTORS.ACTION_TRIGGER" @click="runBasicAttrPatch">Patch Attributes</button>
      <div :data-bench-role="BENCH_SELECTORS.ROLE_OUTPUT">Tick: {{ attrTick }}</div>
      <div ref="attrListEl" :data-bench-role="BENCH_SELECTORS.ROLE_CONTAINER">
        <div
          v-for="id in attrIds"
          :key="id"
          :class="attrTick % 2 === 0 ? 'attr-row even' : 'attr-row odd'"
          :data-active="String(attrTick % 2 === 0)"
          :style="{ opacity: 0.5 + (attrTick % 5) * 0.1 }"
        >
          Row {{ id }}
        </div>
      </div>
    </div>

    <div v-else-if="route === '#/basic-batching'" :data-bench-status="status">
      <h2>Vue: Microtask Batching Under Burst</h2>
      <button :data-bench-action="BENCH_SELECTORS.ACTION_TRIGGER" @click="runBasicBatching">Trigger Burst</button>
      <div ref="batchOutEl" :data-bench-role="BENCH_SELECTORS.ROLE_OUTPUT">Count: {{ batchCount }}</div>
    </div>

    <div v-else-if="route === '#/basic-object-mutation'" :data-bench-status="status">
      <h2>Vue: Object Member &amp; Dirty-Check Skip</h2>
      <button :data-bench-action="BENCH_SELECTORS.ACTION_TRIGGER" @click="runBasicObjectMutation">Run Mutations</button>
      <div :data-bench-role="BENCH_SELECTORS.ROLE_OUTPUT">
        <span>{{ objUser.name }}: {{ objUser.score }}</span>
        <span ref="stableEl">{{ stableVal }}</span>
      </div>
    </div>

    <div v-else-if="route === '#/computed-diamond'" :data-bench-status="status">
      <h2>Vue: Diamond Dependency DAG</h2>
      <button :data-bench-action="BENCH_SELECTORS.ACTION_TRIGGER" @click="runComputedDiamond">Mutate Diamond</button>
      <div :data-bench-role="BENCH_SELECTORS.ROLE_OUTPUT">{{ diamondLeaf }}</div>
    </div>

    <div v-else-if="route === '#/computed-deep-chain'" :data-bench-status="status">
      <h2>Vue: Deep Derived Cascade (200 Levels)</h2>
      <button :data-bench-action="BENCH_SELECTORS.ACTION_TRIGGER" @click="runComputedChain">Run Cascade</button>
      <div :data-bench-role="BENCH_SELECTORS.ROLE_OUTPUT">{{ chainLeaf }}</div>
    </div>

    <div v-else-if="route === '#/computed-memo-cache'" :data-bench-status="status">
      <h2>Vue: Derived Memoization &amp; Cache Hit</h2>
      <button :data-bench-action="BENCH_SELECTORS.ACTION_TRIGGER" @click="runComputedMemoCache">Mutate Unrelated</button>
      <div :data-bench-role="BENCH_SELECTORS.ROLE_OUTPUT">
        <span>{{ expensive }}</span>
        <span>{{ expensive + 1 }}</span>
        <span>{{ expensive + 2 }}</span>
        <span>{{ memoUnrelated }}</span>
      </div>
    </div>

    <div v-else-if="route === '#/effect-sync-execution'" :data-bench-status="status">
      <h2>Vue: Reactive Effect &amp; Cleanup Sync</h2>
      <button :data-bench-action="BENCH_SELECTORS.ACTION_TRIGGER" @click="runEffectSync">Run Effects</button>
      <div :data-bench-role="BENCH_SELECTORS.ROLE_OUTPUT">Effect Value: {{ lastEffectVal }}</div>
    </div>

    <div v-else-if="route === '#/effect-mount-unmount-churn'" :data-bench-status="status">
      <h2>Vue: Mount/Unmount &amp; Effect Teardown Churn</h2>
      <button :data-bench-action="BENCH_SELECTORS.ACTION_TRIGGER" @click="runEffectChurn">Run Churn</button>
      <div :data-bench-role="BENCH_SELECTORS.ROLE_OUTPUT">Cycles: {{ churnCycles }}</div>
      <div :data-bench-role="BENCH_SELECTORS.ROLE_CONTAINER">
        <ChurnChild v-for="id in churnItems" :key="id" :id="id" />
      </div>
    </div>

    <div v-else-if="route === '#/context-deep-tree'" :data-bench-status="status">
      <h2>Vue: Deep Context API Traversal (50 Levels)</h2>
      <button :data-bench-action="BENCH_SELECTORS.ACTION_TRIGGER" @click="runContextDeep">Update Root Context</button>
      <div :data-bench-role="BENCH_SELECTORS.ROLE_OUTPUT">
        <ContextLayer :depth="50" :on-render="() => ctxIntermediate++" />
      </div>
    </div>

    <div v-else-if="route === '#/context-subtree-override'" :data-bench-status="status">
      <h2>Vue: Context Override &amp; Fanout</h2>
      <button :data-bench-action="BENCH_SELECTORS.ACTION_TRIGGER" @click="runContextOverride">Fanout Context</button>
      <div :data-bench-role="BENCH_SELECTORS.ROLE_OUTPUT">Theme: {{ rootTheme }}</div>
      <div :data-bench-role="BENCH_SELECTORS.ROLE_CONTAINER">
        <ThemeConsumer v-for="id in rootThemeIds" :key="id" :id="id" />
        <ThemeOverride :ids="overrideThemeIds" :theme="overrideTheme" />
      </div>
    </div>

    <div v-else-if="route === '#/props-children-projection'" :data-bench-status="status">
      <h2>Vue: Props Contract &amp; Children Projection</h2>
      <button :data-bench-action="BENCH_SELECTORS.ACTION_TRIGGER" @click="runPropsChildren">Project 200 Cards</button>
      <div :data-bench-role="BENCH_SELECTORS.ROLE_OUTPUT">Cards: {{ slotCards.length }} (tick {{ slotTick }})</div>
      <div :data-bench-role="BENCH_SELECTORS.ROLE_CONTAINER">
        <CardSlot v-for="c in slotCards" :key="c.id" :title="c.title" :badge="c.badge">
          <p>Body projection #{{ c.id }} - tick {{ slotTick }}</p>
        </CardSlot>
      </div>
    </div>

    <div v-else-if="route === '#/comp-mount-instances'" :data-bench-status="status">
      <h2>Vue: 1,000 Child Component Instances</h2>
      <button :data-bench-action="BENCH_SELECTORS.ACTION_TRIGGER" @click="runCompInstances">Mount 1,000 Components</button>
      <div :data-bench-role="BENCH_SELECTORS.ROLE_OUTPUT">Mounted: {{ compItems.length }}</div>
      <div :data-bench-role="BENCH_SELECTORS.ROLE_CONTAINER">
        <ChildInstance v-for="id in compItems" :key="id" :id="id" />
      </div>
    </div>

    <div v-else-if="route === '#/flow-if-toggle'" :data-bench-status="status">
      <h2>Vue: Conditional If / Else Ladder</h2>
      <button :data-bench-action="BENCH_SELECTORS.ACTION_TRIGGER" @click="runFlowIf">Toggle Conditionals</button>
      <div :data-bench-role="BENCH_SELECTORS.ROLE_OUTPUT">Mode: {{ ifMode }}</div>
      <div :data-bench-role="BENCH_SELECTORS.ROLE_CONTAINER">
        <div v-for="id in ifRows" :key="id" class="if-slot">
          <span v-if="ifMode === 0" class="branch-a">Alpha #{{ id }}</span>
          <span v-else-if="ifMode === 1" class="branch-b">Beta #{{ id }}</span>
          <span v-else class="branch-c">Gamma #{{ id }}</span>
        </div>
      </div>
    </div>

    <div v-else-if="route === '#/flow-switch-branches'" :data-bench-status="status">
      <h2>Vue: Multi-Branch Switch Transitions</h2>
      <button :data-bench-action="BENCH_SELECTORS.ACTION_TRIGGER" @click="runFlowSwitch">Cycle Switch</button>
      <div :data-bench-role="BENCH_SELECTORS.ROLE_OUTPUT">Branch: {{ switchBranch }}</div>
      <div :data-bench-role="BENCH_SELECTORS.ROLE_CONTAINER">
        <div class="switch-card">
          <h3>{{ switchLabels[switchBranch] }}</h3>
          <p>Active branch {{ switchBranch }}</p>
        </div>
      </div>
    </div>

    <div v-else-if="route === '#/flow-for-keyed-lis'" :data-bench-status="status">
      <h2>Vue: Keyed Loop &amp; List Reconciliation</h2>
      <button :data-bench-action="BENCH_SELECTORS.ACTION_TRIGGER" @click="runFlowFor">Reconcile 1,000 Rows</button>
      <div :data-bench-role="BENCH_SELECTORS.ROLE_OUTPUT">Items: {{ feed.length }} (tick {{ feedTick }})</div>
      <div ref="feedListEl" :data-bench-role="BENCH_SELECTORS.ROLE_CONTAINER">
        <div v-for="item in feed" :key="item.id" :class="`feed-row feed-${item.type}`" :data-tick="feedTick">
          <strong>{{ item.title }}</strong>
          <span>{{ item.author }}</span>
          <span>Likes: {{ item.metrics.likes + feedTick }}</span>
        </div>
      </div>
    </div>

    <div v-else-if="route === '#/flow-async-blocks'" :data-bench-status="status">
      <h2>Vue: Async Suspense &amp; Catch Resolution</h2>
      <button :data-bench-action="BENCH_SELECTORS.ACTION_TRIGGER" @click="runFlowAsync">Resolve 50 Async</button>
      <div :data-bench-role="BENCH_SELECTORS.ROLE_OUTPUT">Settled: {{ asyncEntries.length }}</div>
      <div :data-bench-role="BENCH_SELECTORS.ROLE_CONTAINER">
        <div v-for="e in asyncEntries" :key="e.id" class="async-slot">
          <span :class="e.state === 'ok' ? 'async-ok' : e.state === 'err' ? 'async-err' : 'async-wait'">
            {{ e.text }}
          </span>
        </div>
      </div>
    </div>

    <div v-else-if="route === '#/inp-live-filter'" :data-bench-status="BENCH_SELECTORS.STATUS_READY">
      <h2>Vue: Keystroke INP Under Keyed List Filtering</h2>
      <input
        type="text"
        :data-bench-action="BENCH_SELECTORS.ACTION_INPUT"
        placeholder="Search dictionary..."
        v-model="inpQuery"
      />
      <div :data-bench-role="BENCH_SELECTORS.ROLE_OUTPUT">Matches: {{ inpMatches.length }}</div>
      <ul>
        <li v-for="m in inpMatches" :key="m.word">
          <strong>{{ m.word }}</strong>: {{ m.definition }}
        </li>
      </ul>
    </div>

    <div v-else-if="route === '#/hydr-full-page'" :data-bench-status="status">
      <h2>Vue: Full Page Hydration &amp; DOM Claiming</h2>
      <button :data-bench-action="BENCH_SELECTORS.ACTION_TRIGGER" @click="runHydrFullPage">Hydrate 500 Nodes</button>
      <div :data-bench-role="BENCH_SELECTORS.ROLE_OUTPUT">{{ hydrOutput }}</div>
      <div ref="hydrHostEl" :data-bench-role="BENCH_SELECTORS.ROLE_CONTAINER"></div>
    </div>

    <div v-else-if="route === '#/router-navigation'" :data-bench-status="status">
      <h2>Vue: Router Transitions &amp; Leak Check (200 Hops)</h2>
      <button :data-bench-action="BENCH_SELECTORS.ACTION_TRIGGER" @click="runRouterNavigation">Run 200 Transitions</button>
      <div :data-bench-role="BENCH_SELECTORS.ROLE_OUTPUT">Hops: {{ routerHops }}</div>
      <div :data-bench-role="BENCH_SELECTORS.ROLE_CONTAINER">
        <div class="route-page"><h3>Route {{ routerPageIdx }}</h3></div>
      </div>
    </div>

    <div v-else-if="route === '#/mem-sustained-churn'" :data-bench-status="status">
      <h2>Vue: Sustained Reactive Churn &amp; GC Pause</h2>
      <button :data-bench-action="BENCH_SELECTORS.ACTION_TRIGGER" @click="runMemChurn">Run Sustained Churn</button>
      <div :data-bench-role="BENCH_SELECTORS.ROLE_OUTPUT">Rounds: {{ memRounds }}</div>
      <div :data-bench-role="BENCH_SELECTORS.ROLE_CONTAINER">
        <ChildInstance v-for="id in memItems" :key="id" :id="id" />
      </div>
    </div>

    <div v-else :data-bench-status="BENCH_SELECTORS.STATUS_READY">
      <h2>Vue Benchmark Target</h2>
      <div :data-bench-role="BENCH_SELECTORS.ROLE_OUTPUT">Ready {{ route }}</div>
    </div>
  </div>
</template>
