/**
 * @file main.ts
 * DriftJS feature-wise benchmark harness mounting compiled .drift SFC modules.
 */

import { BENCH_SELECTORS } from 'driftjs-benchmark-core';
import type { CompiledModule } from 'driftjs-compiler';
import { mount, type DriftClientVM } from 'driftjs-dom';

import BasicTextPatch from './scenarios/basic/BasicTextPatch.drift';
import BasicAttrPatch from './scenarios/basic/BasicAttrPatch.drift';
import BasicBatching from './scenarios/basic/BasicBatching.drift';
import BasicObjectMutation from './scenarios/basic/BasicObjectMutation.drift';

import ComputedDiamond from './scenarios/computed/ComputedDiamond.drift';
import ComputedChain from './scenarios/computed/ComputedChain.drift';
import ComputedMemoCache from './scenarios/computed/ComputedMemoCache.drift';

import EffectSync from './scenarios/effects/EffectSync.drift';
import EffectChurn from './scenarios/effects/EffectChurn.drift';

import ContextDeepTree from './scenarios/context/ContextDeepTree.drift';
import ContextOverride from './scenarios/context/ContextOverride.drift';
import PropsChildren from './scenarios/context/PropsChildren.drift';
import CompInstances from './scenarios/context/CompInstances.drift';

import FlowIf from './scenarios/flow/FlowIf.drift';
import FlowSwitch from './scenarios/flow/FlowSwitch.drift';
import FlowForKeyed from './scenarios/flow/FlowForKeyed.drift';
import FlowAsync from './scenarios/flow/FlowAsync.drift';
import InpLiveFilter from './scenarios/flow/InpLiveFilter.drift';

import HydrFullPage from './scenarios/hydration/HydrFullPage.drift';
import HydrSelectiveIslands from './scenarios/hydration/HydrSelectiveIslands.drift';

import RouterNavigation from './scenarios/router/RouterNavigation.drift';
import MemSustainedChurn from './scenarios/router/MemSustainedChurn.drift';

const ROUTE_COMPONENTS: Record<string, CompiledModule> = {
  '#/basic-text-patch': BasicTextPatch,
  '#/basic-attr-patch': BasicAttrPatch,
  '#/basic-batching': BasicBatching,
  '#/basic-object-mutation': BasicObjectMutation,
  '#/computed-diamond': ComputedDiamond,
  '#/computed-deep-chain': ComputedChain,
  '#/computed-memo-cache': ComputedMemoCache,
  '#/effect-sync-execution': EffectSync,
  '#/effect-mount-unmount-churn': EffectChurn,
  '#/context-deep-tree': ContextDeepTree,
  '#/context-subtree-override': ContextOverride,
  '#/props-children-projection': PropsChildren,
  '#/comp-mount-instances': CompInstances,
  '#/flow-if-toggle': FlowIf,
  '#/flow-switch-branches': FlowSwitch,
  '#/flow-for-keyed-lis': FlowForKeyed,
  '#/flow-async-blocks': FlowAsync,
  '#/inp-live-filter': InpLiveFilter,
  '#/hydr-full-page': HydrFullPage,
  '#/hydr-selective-islands': HydrSelectiveIslands,
  '#/router-navigation': RouterNavigation,
  '#/mem-sustained-churn': MemSustainedChurn,
};

const app = document.getElementById('app')!;
let activeVm: DriftClientVM | null = null;

function renderRoute() {
  if (activeVm) {
    activeVm.unmount();
    activeVm = null;
  }
  app.innerHTML = '';

  const hash = window.location.hash || '#/';
  const mod = ROUTE_COMPONENTS[hash];

  if (mod) {
    activeVm = mount(mod, app);
    return;
  }

  app.innerHTML = `
    <div ${BENCH_SELECTORS.STATUS_ATTR}="${BENCH_SELECTORS.STATUS_READY}">
      <h2>DriftJS Feature-Wise Benchmark Target</h2>
      <div ${BENCH_SELECTORS.ROLE_ATTR}="${BENCH_SELECTORS.ROLE_OUTPUT}">Ready</div>
    </div>
  `;
}

window.addEventListener('hashchange', renderRoute);
renderRoute();
