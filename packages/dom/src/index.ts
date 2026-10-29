import type {
  CompiledModule,
  ReactiveBinding,
  DerivedBinding,
  EffectBinding,
  ItemRecord,
  VMExecutionOptions,
  ReactiveRegion,
  RunningEffect,
} from "../types/index.js";
import { Opcode, VMMode } from "../types/index.js";
import { reconcileKeyedList } from "./reconciler.js";
import { HydrationCursor } from "./hydration.js";
import {
  MAX_REGISTERS,
  setScopeValue,
  evaluateExpression,
  resolveIterable,
  resolveComponentModule,
  evaluatePropsSpec,
  normalizeStyle,
  pushActiveVM,
  popActiveVM,
  getActiveVM,
  createContext,
  provide,
  inject,
  provideContext,
  injectContext,
  effect,
  onMount,
  onUnmount,
  type Context,
} from "driftjs-shared";



const NON_BUBBLING_EVENTS = new Set([
  'focus',
  'blur',
  'mouseenter',
  'mouseleave',
  'scroll',
  'load',
  'unload',
  'error',
  'pointerenter',
  'pointerleave',
]);

/**
 * Removes all DOM nodes situated strictly between startAnchor and endAnchor comments.
 */
function clearBetweenAnchors(startAnchor: Node, endAnchor: Node, vm?: DriftClientVM): void {
  const parent = startAnchor.parentNode;
  if (!parent) return;
  let curr = startAnchor.nextSibling;
  while (curr && curr !== endAnchor) {
    const next = curr ? curr.nextSibling : null;
    if (curr && curr.parentNode === parent) {
      if (vm) {
        vm.unmountSubtree(curr);
      }
      parent.removeChild(curr);
    }
    curr = next;
  }
}

/**
 * Creates/registers a fine-grained reactive state cell value.
 */
function state<T>(initialValue: T): T {
  return initialValue;
}

/**
 * Creates a memoized derivation node.
 */
function derived<T>(computeFn: () => T | any): T {
  return typeof computeFn === 'function' ? computeFn() : computeFn;
}

/**
 * Safely copies props properties onto the props() accessor function, guarding
 * against read-only function properties like 'name' and 'length'.
 */
function assignPropsToFn(targetFn: any, source: any): void {
  if (!source || (typeof source !== 'object' && typeof source !== 'function')) return;
  for (const key of Object.keys(source)) {
    try {
      Object.defineProperty(targetFn, key, {
        value: source[key],
        writable: true,
        configurable: true,
        enumerable: true,
      });
    } catch {
      targetFn[key] = source[key];
    }
  }
}

/**
 * Initializes validated component props contract with fallback defaults and immutability.
 */
function props<T = Record<string, any>>(specOrDefaults?: T): T {
  const vm = getActiveVM();
  const currentProps = (vm && vm.scope && vm.scope.props) || {};
  const result: Record<string, any> = {};

  const getProp = (key: string) => {
    if (typeof currentProps === 'function') {
      return Object.prototype.propertyIsEnumerable.call(currentProps, key) ? currentProps[key] : undefined;
    }
    return currentProps[key];
  };

  if (specOrDefaults && typeof specOrDefaults === 'object') {
    for (const key of Object.keys(specOrDefaults as any)) {
      const val = (specOrDefaults as any)[key];
      const supplied = getProp(key);
      if (typeof val !== 'function') {
        result[key] = supplied !== undefined ? supplied : val;
      } else {
        result[key] = supplied;
      }
    }
  }
  for (const key of Object.keys(currentProps)) {
    if (result[key] === undefined) {
      result[key] = currentProps[key];
    }
  }
  return Object.freeze(result) as T;
}

/**
 * Register-based Virtual Machine for executing compiled DriftJS templates.
 */
export class DriftClientVM {
  private static readonly MAX_REGISTERS = 256;
  public static activeVMCount = 0;
  private static globalDelegatedListeners = new Map<Document, Map<string, { listener: (e: Event) => void; useCapture: boolean }>>();

  private readonly registers: (Node | any)[] = new Array(DriftClientVM.MAX_REGISTERS);
  public scope: Record<string, any> = {};
  private module: CompiledModule | null = null;
  private mode: VMMode = VMMode.MOUNT;
  private declaredVars: Set<string> = new Set();
  private reactiveBindingsMap = new Map<string, readonly number[]>();
  private typedBindingsMap = new Map<string, ReactiveBinding[]>();
  private pcLastValueCache = new Map<number, any>();
  private updatedPcs = new Set<number>();
  private regionCollectorStack: ReactiveRegion[][] = [];
  private doc: Document | null = null;
  private reactiveRegions = new Set<ReactiveRegion>();
  private reactiveRegionsIndex = new Map<string, Set<ReactiveRegion>>();
  private nodeToRegions = new Map<Node, Set<ReactiveRegion>>();
  private delegatedEvents = new Set<string>();
  private static eventHandlersMap = new WeakMap<Node, Record<string, (e: Event) => void>>();
  private cursor: HydrationCursor | null = null;
  private childVMs = new WeakMap<Node, { vm: DriftClientVM; scope: Record<string, any>; propsSpec: any; nodes?: Node[]; childrenVM?: DriftClientVM | null }>();
  private mountedChildVMs = new Set<DriftClientVM>();
  private pendingDirtyVars = new Set<string>();
  private isUpdateScheduled = false;
  private isUnmounted = false;
  private static readonly MAX_FLUSH_ITERATIONS = 100;
  private depToDerived = new Map<string, DerivedBinding[]>();
  private derivedCache = new Map<string, { val: any; isDirty: boolean; exprConst: any }>();
  private effects: RunningEffect[] = [];
  private depToEffects = new Map<string, RunningEffect[]>();
  private pendingEffects = new Set<RunningEffect>();
  private isRunningEffects = false;

  public parentVM: DriftClientVM | null = null;
  public contextMap = new Map<symbol | string, any>();
  public unmountCallbacks: (() => void)[] = [];

  constructor() {
    DriftClientVM.activeVMCount++;
  }

  public registerProgrammaticEffect(fn: () => void | (() => void) | Promise<any>, isMountOnly: boolean = false): void {
    const runningEff: RunningEffect = {
      deps: [],
      rawFn: fn,
      isDirty: true,
      isMountOnly,
    };
    this.effects.push(runningEff);
    this.pendingEffects.add(runningEff);
  }

  public applyDOMAttribute(
    elem: Node | null,
    attrName: string,
    val: any,
    _scope: Record<string, any>,
  ): void {
    if (!elem) return;

    if (attrName.startsWith('on')) {
      const eventName = attrName.slice(2).toLowerCase();
      if (typeof val === 'function') {
        let handlers = DriftClientVM.eventHandlersMap.get(elem);
        if (!handlers) {
          handlers = {};
          DriftClientVM.eventHandlersMap.set(elem, handlers);
        }

        const existingHandler = handlers[eventName];
        if (existingHandler && (existingHandler as any)._fn) {
          (existingHandler as any)._fn = val;
          (existingHandler as any)._vm = this;
        } else {
          const vm = this;
          const wrappedHandler = function (this: any, ...args: any[]) {
            const currentFn = (wrappedHandler as any)._fn;
            if (typeof currentFn !== 'function') return;

            const result = currentFn.apply(this, args);

            const targetVM = (wrappedHandler as any)._vm || vm;
            if (targetVM.pendingDirtyVars.size > 0 || targetVM.pendingEffects.size > 0) {
              targetVM.flushUpdates();
            }
            return result;
          };
          (wrappedHandler as any)._fn = val;
          (wrappedHandler as any)._vm = this;
          handlers[eventName] = wrappedHandler;
        }
        this.ensureEventDelegated(eventName);
      } else {
        const handlers = DriftClientVM.eventHandlersMap.get(elem);
        if (handlers && handlers[eventName]) {
          delete handlers[eventName];
        }
        if (typeof (elem as Element).removeAttribute === 'function') {
          if ((elem as Element).hasAttribute(attrName)) {
            (elem as Element).removeAttribute(attrName);
          }
        }
      }
    } else {
      if (attrName === 'style') {
        val = normalizeStyle(val);
      }
      if (attrName in elem && (attrName === 'value' || attrName === 'checked' || attrName === 'selected' || attrName === 'disabled')) {
        const targetVal = val ?? '';
        if ((elem as any)[attrName] !== targetVal) {
          (elem as any)[attrName] = targetVal;
        }
      }
      if (typeof (elem as Element).setAttribute === 'function') {
        const isAriaOrData = attrName.startsWith('aria-') || attrName.startsWith('data-');
        if (val === true) {
          const target = isAriaOrData ? 'true' : '';
          if ((elem as Element).getAttribute(attrName) !== target) {
            (elem as Element).setAttribute(attrName, target);
          }
        } else if (val === false) {
          if (isAriaOrData) {
            if ((elem as Element).getAttribute(attrName) !== 'false') {
              (elem as Element).setAttribute(attrName, 'false');
            }
          } else if (typeof (elem as Element).removeAttribute === 'function') {
            if ((elem as Element).hasAttribute(attrName)) {
              (elem as Element).removeAttribute(attrName);
            }
          }
        } else if (val == null || (attrName === 'style' && val === '')) {
          if (typeof (elem as Element).removeAttribute === 'function') {
            if ((elem as Element).hasAttribute(attrName)) {
              (elem as Element).removeAttribute(attrName);
            }
          }
        } else {
          const strVal = String(val);
          if ((elem as Element).getAttribute(attrName) !== strVal) {
            (elem as Element).setAttribute(attrName, strVal);
          }
        }
      }
    }
  }

  private addNodeRegion(node: Node, region: ReactiveRegion): void {
    let set = this.nodeToRegions.get(node);
    if (!set) {
      set = new Set<ReactiveRegion>();
      this.nodeToRegions.set(node, set);
    }
    set.add(region);
  }

  private removeNodeRegion(node: Node, region: ReactiveRegion): void {
    const set = this.nodeToRegions.get(node);
    if (set) {
      set.delete(region);
      if (set.size === 0) this.nodeToRegions.delete(node);
    }
  }

  public unmountSubtree(node: Node | null): void {
    if (!node) return;
    const entry = this.childVMs.get(node);

    if (entry) {
      if (this.mountedChildVMs.has(entry.vm)) {
        this.mountedChildVMs.delete(entry.vm);
        entry.vm.unmount();
      }
      if (entry.childrenVM) {
        this.mountedChildVMs.delete(entry.childrenVM);
        entry.childrenVM.unmount();
      }
      if (entry.nodes) {
        for (const n of entry.nodes) {
          this.childVMs.delete(n);
        }
      } else {
        this.childVMs.delete(node);
      }
    }

    const directRegions = this.nodeToRegions.get(node);
    if (directRegions) {
      for (const region of Array.from(directRegions)) {
        this.removeRegion(region);
      }
    }

    const children = (node as any).childNodes;
    if (children) {
      for (let i = 0; i < children.length; i++) {
        const child = children[i];
        if (child) {
          this.unmountSubtree(child);
        }
      }
    }
  }

  public registerRegion(region: ReactiveRegion): void {
    this.reactiveRegions.add(region);
    for (const dep of region.deps) {
      let set = this.reactiveRegionsIndex.get(dep);
      if (!set) {
        set = new Set<ReactiveRegion>();
        this.reactiveRegionsIndex.set(dep, set);
      }
      set.add(region);
    }
    if (region.startAnchor) this.addNodeRegion(region.startAnchor, region);
    if (region.endAnchor) this.addNodeRegion(region.endAnchor, region);
    if (region.parentNode) this.addNodeRegion(region.parentNode, region);

    if (this.regionCollectorStack.length > 0) {
      this.regionCollectorStack[this.regionCollectorStack.length - 1]!.push(region);
    }
  }

  public removeRegion(region: ReactiveRegion): void {
    if (region.childRegions) {
      for (const child of region.childRegions) {
        this.removeRegion(child);
      }
      region.childRegions = [];
    }

    for (const dep of region.deps) {
      const set = this.reactiveRegionsIndex.get(dep);
      if (set) {
        set.delete(region);
        if (set.size === 0) this.reactiveRegionsIndex.delete(dep);
      }
    }

    if (region.startAnchor) this.removeNodeRegion(region.startAnchor, region);
    if (region.endAnchor) this.removeNodeRegion(region.endAnchor, region);
    if (region.parentNode) this.removeNodeRegion(region.parentNode, region);

    this.reactiveRegions.delete(region);
  }

  public unmount(): void {
    if (this.isUnmounted) return;
    this.isUnmounted = true;

    if (DriftClientVM.activeVMCount > 0) {
      DriftClientVM.activeVMCount--;
    }

    try {
      if (typeof window !== 'undefined' && (window as any).__DRIFT_DEVTOOLS_GLOBAL_HOOK__) {
        (window as any).__DRIFT_DEVTOOLS_GLOBAL_HOOK__.unregisterVM(this);
      }
    } catch {}


    for (const childVM of Array.from(this.mountedChildVMs)) {
      childVM.unmount();
    }
    this.mountedChildVMs.clear();

    for (const region of Array.from(this.reactiveRegions)) {
      this.removeRegion(region);
    }
    this.reactiveRegions.clear();
    this.reactiveRegionsIndex.clear();

    if (DriftClientVM.activeVMCount === 0 && DriftClientVM.globalDelegatedListeners.size > 0) {
      for (const [docRoot, listenersMap] of DriftClientVM.globalDelegatedListeners.entries()) {
        for (const [eventName, { listener, useCapture }] of listenersMap.entries()) {
          docRoot.removeEventListener(eventName, listener, useCapture);
        }
      }
      DriftClientVM.globalDelegatedListeners.clear();
    }

    this.clearEffects();

    if (this.unmountCallbacks && this.unmountCallbacks.length > 0) {
      for (const cb of this.unmountCallbacks) {
        try {
          cb();
        } catch (e) {
          console.error(e);
        }
      }
      this.unmountCallbacks = [];
    }

    this.registers.fill(null);
    this.pendingDirtyVars.clear();
    this.depToDerived.clear();
    this.derivedCache.clear();
    this.delegatedEvents.clear();
    this.isUpdateScheduled = false;
    this.scope = {};
    this.module = null;
    this.contextMap.clear();
    this.parentVM = null;
  }

  private clearEffects(): void {
    for (const eff of this.effects) {
      if (typeof eff.cleanup === 'function') {
        try {
          eff.cleanup();
        } catch (err) {
          console.error('[DriftJS] Error executing effect cleanup:', err);
        }
        eff.cleanup = undefined;
      }
    }
    this.effects = [];
    this.depToEffects.clear();
    this.pendingEffects.clear();
  }

  public markDirty(varName: string): void {
    if (!this.module) return;
    this.pendingDirtyVars.add(varName);
    this.invalidateDerived(varName);
    this.invalidateEffects(varName);
    try {
      if (typeof window !== 'undefined' && (window as any).__DRIFT_DEVTOOLS_GLOBAL_HOOK__) {
        (window as any).__DRIFT_DEVTOOLS_GLOBAL_HOOK__.emitDirty(this, varName);
      }
    } catch {}
    if (!this.isUpdateScheduled) {
      this.isUpdateScheduled = true;
      queueMicrotask(() => this.flushUpdates());
    }
  }

  private invalidateDerived(varName: string, visited: Set<string> = new Set()): void {
    if (visited.has(varName)) return;
    visited.add(varName);

    const derivedList = this.depToDerived.get(varName);
    if (derivedList && derivedList.length > 0) {
      for (const d of derivedList) {
        const cache = this.derivedCache.get(d.name);
        if (cache) {
          cache.isDirty = true;
        }
        this.pendingDirtyVars.add(d.name);
        this.invalidateEffects(d.name);
        this.invalidateDerived(d.name, visited);
      }
    }
  }

  private invalidateEffects(varName: string): void {
    const effectList = this.depToEffects.get(varName);
    if (effectList && effectList.length > 0) {
      for (const eff of effectList) {
        if (!eff.isMountOnly) {
          eff.isDirty = true;
          this.pendingEffects.add(eff);
        }
      }
    }
  }

  private flushUpdates(): void {
    this.isUpdateScheduled = false;
    if (!this.module || (this.pendingDirtyVars.size === 0 && this.pendingEffects.size === 0)) return;

    let iterations = 0;
    while (this.pendingDirtyVars.size > 0 || this.pendingEffects.size > 0) {
      if (iterations >= DriftClientVM.MAX_FLUSH_ITERATIONS) {
        this.pendingDirtyVars.clear();
        this.pendingEffects.clear();
        console.error(
          `DriftClientVM: Maximum recursive update limit (${DriftClientVM.MAX_FLUSH_ITERATIONS}) exceeded. Possible infinite reactivity loop detected.`
        );
        break;
      }
      iterations++;
      if (this.pendingDirtyVars.size > 0) {
        const dirty = new Set(this.pendingDirtyVars);
        this.pendingDirtyVars.clear();
        this.triggerUpdates(dirty);
      }
      if (this.pendingEffects.size > 0) {
        this.flushPendingEffects();
      }
    }
  }

  public flushPendingEffects(): void {
    if (this.isRunningEffects || this.pendingEffects.size === 0 || this.isUnmounted) return;
    this.isRunningEffects = true;
    try {
      const effectsToRun = Array.from(this.pendingEffects);
      this.pendingEffects.clear();
      for (const eff of effectsToRun) {
        if (this.isUnmounted) break;
        if (typeof eff.cleanup === 'function') {
          try {
            eff.cleanup();
          } catch (err) {
            console.error('[DriftJS] Error executing effect cleanup:', err);
          }
          eff.cleanup = undefined;
        }

        try {
          let res: any;
          if (eff.rawFn) {
            res = eff.rawFn();
          } else if (eff.exprConst) {
            res = evaluateExpression(eff.exprConst, this.scope, this.declaredVars);
          }
          if (typeof res === 'function') {
            eff.cleanup = res;
          }
        } catch (err) {
          console.error('[DriftJS] Error executing effect callback:', err);
        }
        eff.isDirty = false;
      }
    } finally {
      this.isRunningEffects = false;
    }
  }


  private updateChildComponentProps(childScope: Record<string, any>, childVM: DriftClientVM, newPropsObj: Record<string, any>): void {
    const oldProps = typeof childScope.props === 'function' ? { ...childScope.props } : (childScope.props || {});
    const propsFn = function(specOrDefaults?: any) {
      return props(specOrDefaults);
    };
    Object.assign(propsFn, newPropsObj);
    childScope.props = propsFn;

    const dirtyPropVars = new Set<string>();

    for (const key of Object.keys(newPropsObj)) {
      if (key === '__drift_props__' || key === '__proto__' || key === 'constructor' || key === 'prototype' || key === '__drift_mark_dirty__') continue;
      const newVal = newPropsObj[key];
      const oldVal = oldProps[key];
      if (newVal !== oldVal) {
        childScope[key] = newVal;
        dirtyPropVars.add(key);
      }
    }

    for (const key of Object.keys(oldProps)) {
      if (key === '__drift_props__' || key === '__proto__' || key === 'constructor' || key === 'prototype' || key === '__drift_mark_dirty__') continue;
      if (!Object.prototype.hasOwnProperty.call(newPropsObj, key)) {
        childScope[key] = undefined;
        dirtyPropVars.add(key);
      }
    }

    if (dirtyPropVars.size > 0) {
      dirtyPropVars.add('props');
      if (childVM) {
        childVM.triggerUpdates(dirtyPropVars);
      }
    }
  }

  private ensureEventDelegated(eventName: string): void {
    if (this.delegatedEvents.has(eventName)) return;
    this.delegatedEvents.add(eventName);

    const root = this.doc || (typeof document !== 'undefined' ? document : null);
    if (!root) return;

    let docListeners = DriftClientVM.globalDelegatedListeners.get(root);
    if (!docListeners) {
      docListeners = new Map();
      DriftClientVM.globalDelegatedListeners.set(root, docListeners);
    }

    if (!docListeners.has(eventName)) {
      const listener = (e: Event) => {
        let curr = e.target as Node | null;
        while (curr && curr !== root) {
          if (curr.nodeType === 1) {
            const handlers = DriftClientVM.eventHandlersMap.get(curr);
            if (handlers && handlers[eventName]) {
              handlers[eventName].call(curr, e);
              if (e.cancelBubble || (NON_BUBBLING_EVENTS.has(eventName) && !e.bubbles)) {
                break;
              }
            }
          }
          curr = curr.parentNode;
        }
      };
      const useCapture = NON_BUBBLING_EVENTS.has(eventName);
      root.addEventListener(eventName, listener, useCapture);
      docListeners.set(eventName, { listener, useCapture });
    }
  }

  private checkRegister(index: number): void {
    if (index < 0 || index >= DriftClientVM.MAX_REGISTERS) {
      throw new Error(`Register index ${index} out of bounds (0-${DriftClientVM.MAX_REGISTERS - 1})`);
    }
  }

  private setRegister(index: number, value: any, registers: (Node | any)[] = this.registers): void {
    this.checkRegister(index);
    registers[index] = value;
  }

  private getRegister(index: number, registers: (Node | any)[] = this.registers): any {
    this.checkRegister(index);
    return registers[index];
  }

  /**
   * Runs the bytecode of a sub-module using a dedicated register window without copying parent registers.
   * Directly returns the created DOM fragment, the exact child reactive regions, and the instantiated registers.
   */
  private runSubModule(
    rawSubMod: { bytecode: readonly number[] | Uint32Array; constants: readonly any[] },
    scope: Record<string, any>
  ): { fragment: DocumentFragment | null; createdRegions: ReactiveRegion[]; registers: (Node | any)[] } {
    const subMod = (resolveComponentModule(rawSubMod) || rawSubMod) as CompiledModule;
    const savedModule = this.module;
    const savedDeclaredVars = this.declaredVars;

    this.module = subMod;
    if (subMod.declaredVars && subMod.declaredVars.length > 0) {
      this.declaredVars = new Set(subMod.declaredVars);
    }

    const createdRegions: ReactiveRegion[] = [];
    this.regionCollectorStack.push(createdRegions);

    const subRegisters = new Array(DriftClientVM.MAX_REGISTERS);
    const fragment = this.executeFrom(0, subMod.bytecode, subMod.constants, scope, VMMode.MOUNT, subRegisters) as DocumentFragment | null;

    this.regionCollectorStack.pop();
    this.module = savedModule;
    this.declaredVars = savedDeclaredVars;
    return { fragment, createdRegions, registers: subRegisters };
  }

  /**
   * Fast-path in-place update for reactive list items with persistent register frames.
   * Executes dynamic instructions recorded in the sub-module's reactiveBindings.
   */
  public updateRowRegisters(
    bodyMod: CompiledModule,
    childScope: Record<string, any>,
    registers: (Node | any)[],
    childRegions?: ReactiveRegion[]
  ): void {
    if (bodyMod.reactiveBindings && bodyMod.reactiveBindings.length > 0) {
      const executedPcs = new Set<number>();
      for (let i = 0; i < bodyMod.reactiveBindings.length; i++) {
        const binding = bodyMod.reactiveBindings[i]!;
        for (let j = 0; j < binding.positions.length; j++) {
          const pc = binding.positions[j]!;
          if (!executedPcs.has(pc)) {
            executedPcs.add(pc);
            this.executeFrom(pc, bodyMod.bytecode, bodyMod.constants, childScope, VMMode.UPDATE, registers);
          }
        }
      }
    }
    if (childRegions && childRegions.length > 0) {
      for (let i = 0; i < childRegions.length; i++) {
        const region = childRegions[i];
        if (region && typeof region.reRender === 'function') {
          region.reRender();
        }
      }
    }
  }

  /**
   * Core execution loop — shared between initial mount (MOUNT mode) and reactive slice execution (UPDATE mode).
   */
  private executeFrom(
    startPc: number,
    bytecode: readonly number[] | Uint32Array,
    constants: readonly any[],
    scope: Record<string, any>,
    mode: VMMode,
    registers: (Node | any)[] = this.registers
  ): Node | null {
    const doc = this.doc!;
    const prevMode = this.mode;
    this.mode = mode;
    let pc = startPc;

    try {
      while (pc < bytecode.length) {
        const opcode = bytecode[pc]!;

        switch (opcode) {
          case Opcode.RETURN: {
            if (this.mode === VMMode.UPDATE) {
              return null;
            }
            pc += 1;
            break;
          }

          case Opcode.CREATE_ELEMENT: {
            if (this.mode === VMMode.MOUNT) {
              const dstReg = bytecode[pc + 1]!;
              const tagConstIdx = bytecode[pc + 2]!;
              const tag = String(constants[tagConstIdx]);
              const elem = this.cursor ? this.cursor.claimElement(tag, doc) : doc.createElement(tag);
              this.setRegister(dstReg, elem, registers);
            }
            pc += 3;
            break;
          }

          case Opcode.MOUNT_COMPONENT: {
            const dstReg = bytecode[pc + 1]!;
            const tagConstIdx = bytecode[pc + 2]!;
            const propsSpecIdx = bytecode[pc + 3]!;

            if (this.mode === VMMode.MOUNT) {
              const tag = String(constants[tagConstIdx]);
              const rawComp = (scope && tag in scope) ? scope[tag] : (typeof globalThis !== 'undefined' && (globalThis as any)[tag]);
              const compMod = resolveComponentModule(rawComp);
              if (compMod) {
                const propsSpec = propsSpecIdx !== 0xFF ? constants[propsSpecIdx] : null;
                const propsObj = evaluatePropsSpec(propsSpec, scope, this.declaredVars);

                let childrenNode: Node | undefined = undefined;
                let childrenVM: DriftClientVM | null = null;
                if (propsSpec && propsSpec.__drift_children__ !== undefined) {
                  const childrenSubMod = constants[propsSpec.__drift_children__] ?? propsSpec.__drift_children__;
                  if (childrenSubMod) {
                    childrenVM = new DriftClientVM();
                    childrenVM.parentVM = this;
                    childrenNode = childrenVM.execute(childrenSubMod, { scope, document: doc, cursor: this.cursor }) as Node | undefined;
                  }
                }

                const childVM = new DriftClientVM();
                childVM.parentVM = this;
                const childScope = Object.assign(Object.create(scope), { props: propsObj }, propsObj);
                const propsFn = function(specOrDefaults?: any) {
                  return props(specOrDefaults);
                };
                assignPropsToFn(propsFn, propsObj);
                childScope.props = propsFn;
                if (childrenNode !== undefined) {
                  childScope.children = childrenNode;
                }
                const compNode = childVM.execute(compMod, { scope: childScope, document: doc, cursor: this.cursor });
                if (compNode) {
                  const childEntry = { vm: childVM, scope: childVM.scope, propsSpec, nodes: [] as Node[], childrenVM };
                  this.childVMs.set(compNode, childEntry);
                  childEntry.nodes.push(compNode);
                  if (compNode.nodeType === 11) {
                    for (let i = 0; i < compNode.childNodes.length; i++) {
                      const childNode = compNode.childNodes[i]!;
                      this.childVMs.set(childNode, childEntry);
                      childEntry.nodes.push(childNode);
                    }
                  }
                  this.mountedChildVMs.add(childVM);
                  if (childrenVM) this.mountedChildVMs.add(childrenVM);
                  this.setRegister(dstReg, compNode, registers);
                }
              }
            } else {
              const compNode = this.getRegister(dstReg, registers);
              const childEntry = compNode ? this.childVMs.get(compNode) : null;
              if (childEntry) {
                if (childEntry.propsSpec) {
                  const { vm: childVM, scope: childScope, propsSpec } = childEntry;
                  const newPropsObj = evaluatePropsSpec(propsSpec, scope, this.declaredVars);
                  this.updateChildComponentProps(childVM.scope, childVM, newPropsObj);
                }
                if (childEntry.childrenVM) {
                  childEntry.childrenVM.triggerUpdates(new Set(this.declaredVars));
                }
              }
            }
            pc += 4;
            break;
          }

          case Opcode.CREATE_TEXT: {
            if (this.mode === VMMode.MOUNT) {
              const dstReg = bytecode[pc + 1]!;
              const text = constants[bytecode[pc + 2]!];
              const val = evaluateExpression(text, scope, this.declaredVars);
              const textNode = this.cursor ? this.cursor.claimText(doc) : doc.createTextNode(val != null ? String(val) : '');
              this.setRegister(dstReg, textNode, registers);
            }
            pc += 3;
            break;
          }

          case Opcode.CREATE_COMMENT: {
            if (this.mode === VMMode.MOUNT) {
              const dstReg = bytecode[pc + 1]!;
              const comment = String(constants[bytecode[pc + 2]!] ?? '');
              const commentNode = this.cursor ? this.cursor.claimComment(comment, doc) : doc.createComment(comment);
              this.setRegister(dstReg, commentNode, registers);
            }
            pc += 3;
            break;
          }

          case Opcode.CREATE_FRAGMENT: {
            if (this.mode === VMMode.MOUNT) {
              const dstReg = bytecode[pc + 1]!;
              this.setRegister(dstReg, doc.createDocumentFragment(), registers);
            }
            pc += 2;
            break;
          }

          case Opcode.APPEND_CHILD: {
            if (this.mode === VMMode.MOUNT) {
              const parent = this.getRegister(bytecode[pc + 1]!, registers);
              const child = this.getRegister(bytecode[pc + 2]!, registers);
              if (parent && child && typeof parent.appendChild === 'function') {
                if (!this.cursor || (child.parentNode !== parent && parent.nodeType !== 11)) {
                  parent.appendChild(child);
                } else if (this.cursor && parent.nodeType === 11) {
                  if (!(parent as any).__drift_nodes__) {
                    (parent as any).__drift_nodes__ = [];
                  }
                  (parent as any).__drift_nodes__.push(child);
                }
              }
            }
            pc += 3;
            break;
          }

          case Opcode.SET_ATTR: {
            const elem = this.getRegister(bytecode[pc + 1]!, registers);
            const attrName = String(constants[bytecode[pc + 2]!]);
            const rawVal = constants[bytecode[pc + 3]!];
            const isDynamic = bytecode[pc + 4]!;

            if (this.mode === VMMode.MOUNT || isDynamic === 1) {
              const val = isDynamic === 1 ? evaluateExpression(rawVal, scope, this.declaredVars) : rawVal;
              if (isDynamic === 1) {
                this.pcLastValueCache.set(pc, val);
              }
              this.applyDOMAttribute(elem, attrName, val, scope);
            }
            pc += 5;
            break;
          }

          case Opcode.INTERPOLATE_TEXT: {
            const dstReg = bytecode[pc + 1]!;
            const expr = constants[bytecode[pc + 2]!];
            const val = evaluateExpression(expr, scope, this.declaredVars);
            this.pcLastValueCache.set(pc, val);

            if (this.mode === VMMode.MOUNT) {
              if (val && typeof val === 'object' && ('nodeType' in val)) {
                this.setRegister(dstReg, val, registers);
              } else {
                const textNode = this.cursor ? this.cursor.claimText(doc) : doc.createTextNode(val != null ? String(val) : '');
                textNode.nodeValue = val != null ? String(val) : '';
                this.setRegister(dstReg, textNode, registers);
              }
            } else {
              const existingNode = this.getRegister(dstReg, registers);
              if (existingNode && existingNode.nodeType === 3) {
                const strVal = val != null ? String(val) : '';
                if (existingNode.nodeValue !== strVal) {
                  existingNode.nodeValue = strVal;
                }
              }
            }
            pc += 3;
            break;
          }

          case Opcode.EXEC_SCRIPT: {
            if (this.mode === VMMode.MOUNT) {
              const scriptBody = constants[bytecode[pc + 1]!];
              if (Array.isArray(scriptBody)) {
                for (const stmt of scriptBody) {
                  evaluateExpression(stmt, scope, this.declaredVars);
                }
              } else if (scriptBody) {
                evaluateExpression(scriptBody, scope, this.declaredVars);
              }
            }
            pc += 2;
            break;
          }

          case Opcode.REACTIVE_IF: {
            const parentReg  = bytecode[pc + 1]!;
            const condIdx    = bytecode[pc + 2]!;
            const consIdx    = bytecode[pc + 3]!;
            const altIdx     = bytecode[pc + 4]!;
            const depsIdx    = bytecode[pc + 5]!;

            const parentElem = this.getRegister(parentReg, registers);
            const condExpr   = constants[condIdx];
            const consMod    = constants[consIdx];
            const altMod     = altIdx !== 0xFF ? constants[altIdx] : null;
            const depsRaw    = constants[depsIdx];
            const deps       = new Set<string>(Array.isArray(depsRaw) ? depsRaw : []);

            const startAnchor = this.cursor ? this.cursor.claimComment('if', doc) : doc.createComment('if');
            if (!startAnchor.parentNode || startAnchor.parentNode !== parentElem) {
              parentElem.appendChild(startAnchor);
            }

            let actualEndAnchor: Comment = !this.cursor ? doc.createComment('/if') : (null as any);
            if (actualEndAnchor) {
              parentElem.appendChild(actualEndAnchor);
            }

            const vm = this;
            let childRegions: ReactiveRegion[] = [];
            let ifRegion: ReactiveRegion | null = null;

            const renderIf = () => {
              for (const r of childRegions) {
                vm.removeRegion(r);
              }
              childRegions = [];
              if (actualEndAnchor && startAnchor.parentNode) {
                clearBetweenAnchors(startAnchor, actualEndAnchor, vm);
              }
              const cond = evaluateExpression(condExpr, scope, vm.declaredVars);
              const subMod = cond ? consMod : altMod;
              if (subMod) {
                const { fragment, createdRegions } = vm.runSubModule(subMod, scope);
                childRegions = createdRegions;
                if (!actualEndAnchor && vm.cursor) {
                  actualEndAnchor = vm.cursor.claimComment('/if', doc);
                  if (!actualEndAnchor.parentNode || actualEndAnchor.parentNode !== parentElem) {
                    parentElem.appendChild(actualEndAnchor);
                  }
                }
                if (fragment && (!vm.cursor || fragment.childNodes.length > 0)) {
                  if (actualEndAnchor && actualEndAnchor.parentNode) {
                    actualEndAnchor.parentNode.insertBefore(fragment, actualEndAnchor);
                  } else {
                    parentElem.appendChild(fragment);
                  }
                }
              } else {
                if (!actualEndAnchor && vm.cursor) {
                  actualEndAnchor = vm.cursor.claimComment('/if', doc);
                  if (!actualEndAnchor.parentNode || actualEndAnchor.parentNode !== parentElem) {
                    parentElem.appendChild(actualEndAnchor);
                  }
                }
              }
              if (ifRegion) {
                ifRegion.childRegions = childRegions;
                ifRegion.endAnchor = actualEndAnchor;
              }
            };
            renderIf();

            if (this.cursor && !actualEndAnchor) {
              actualEndAnchor = this.cursor.claimComment('/if', doc);
              if (!actualEndAnchor.parentNode || actualEndAnchor.parentNode !== parentElem) {
                parentElem.appendChild(actualEndAnchor);
              }
            }

            ifRegion = {
              type: 'if',
              deps,
              reRender: () => {
                renderIf();
              },
              childRegions,
              parentNode: parentElem,
              startAnchor,
              endAnchor: actualEndAnchor,
            };
            this.registerRegion(ifRegion);

            pc += 6;
            break;
          }

          case Opcode.REACTIVE_SWITCH: {
            const parentReg     = bytecode[pc + 1]!;
            const discIdx       = bytecode[pc + 2]!;
            const casesTableIdx = bytecode[pc + 3]!;
            const defaultModIdx = bytecode[pc + 4]!;
            const depsIdx       = bytecode[pc + 5]!;

            const parentElem    = this.getRegister(parentReg, registers);
            const discExpr      = constants[discIdx];
            const casesTable    = constants[casesTableIdx] as { testIdx: number; modIdx: number }[];
            const defaultMod    = defaultModIdx !== 0xFF ? constants[defaultModIdx] : null;
            const depsRaw       = constants[depsIdx];
            const deps          = new Set<string>(Array.isArray(depsRaw) ? depsRaw : []);

            const startAnchor = this.cursor ? this.cursor.claimComment('switch', doc) : doc.createComment('switch');
            if (!startAnchor.parentNode || startAnchor.parentNode !== parentElem) {
              parentElem.appendChild(startAnchor);
            }

            let actualEndAnchor: Comment = !this.cursor ? doc.createComment('/switch') : (null as any);
            if (actualEndAnchor) {
              parentElem.appendChild(actualEndAnchor);
            }

            const vm = this;
            let childRegions: ReactiveRegion[] = [];
            let switchRegion: ReactiveRegion | null = null;

            const renderSwitch = () => {
              for (const r of childRegions) {
                vm.removeRegion(r);
              }
              childRegions = [];
              if (actualEndAnchor && startAnchor.parentNode) {
                clearBetweenAnchors(startAnchor, actualEndAnchor, vm);
              }

              // Evaluate discriminant once into local variable on stack — zero scope pollution
              const discVal = evaluateExpression(discExpr, scope, vm.declaredVars);

              let matchedMod = defaultMod;
              if (Array.isArray(casesTable)) {
                for (let i = 0; i < casesTable.length; i++) {
                  const c = casesTable[i]!;
                  const caseVal = evaluateExpression(constants[c.testIdx], scope, vm.declaredVars);
                  if (discVal === caseVal) {
                    matchedMod = constants[c.modIdx];
                    break;
                  }
                }
              }

              if (matchedMod) {
                const { fragment, createdRegions } = vm.runSubModule(matchedMod, scope);
                childRegions = createdRegions;
                if (!actualEndAnchor && vm.cursor) {
                  actualEndAnchor = vm.cursor.claimComment('/switch', doc);
                  if (!actualEndAnchor.parentNode || actualEndAnchor.parentNode !== parentElem) {
                    parentElem.appendChild(actualEndAnchor);
                  }
                }
                if (fragment && (!vm.cursor || fragment.childNodes.length > 0)) {
                  if (actualEndAnchor && actualEndAnchor.parentNode) {
                    actualEndAnchor.parentNode.insertBefore(fragment, actualEndAnchor);
                  } else {
                    parentElem.appendChild(fragment);
                  }
                }
              } else {
                if (!actualEndAnchor && vm.cursor) {
                  actualEndAnchor = vm.cursor.claimComment('/switch', doc);
                  if (!actualEndAnchor.parentNode || actualEndAnchor.parentNode !== parentElem) {
                    parentElem.appendChild(actualEndAnchor);
                  }
                }
              }
              if (switchRegion) {
                switchRegion.childRegions = childRegions;
                switchRegion.endAnchor = actualEndAnchor;
              }
            };
            renderSwitch();

            if (this.cursor && !actualEndAnchor) {
              actualEndAnchor = this.cursor.claimComment('/switch', doc);
              if (!actualEndAnchor.parentNode || actualEndAnchor.parentNode !== parentElem) {
                parentElem.appendChild(actualEndAnchor);
              }
            }

            switchRegion = {
              type: 'switch',
              deps,
              reRender: () => {
                renderSwitch();
              },
              childRegions,
              parentNode: parentElem,
              startAnchor,
              endAnchor: actualEndAnchor,
            };
            this.registerRegion(switchRegion);

            pc += 6;
            break;
          }

          case Opcode.REACTIVE_FOR: {
            const parentReg   = bytecode[pc + 1]!;
            const iterIdx     = bytecode[pc + 2]!;
            const itemNameIdx = bytecode[pc + 3]!;
            const idxNameIdx  = bytecode[pc + 4]!;
            const keyIdx      = bytecode[pc + 5]!;
            const bodyIdx     = bytecode[pc + 6]!;
            const depsIdx     = bytecode[pc + 7]!;
            const iterDepsIdx = bytecode[pc + 8]!;
            // rowDepsIdx (bytecode[pc + 9]) is implicit — only iterDepsIdx is needed to route at runtime.
            // itemPopulatorIdx (bytecode[pc + 10]): AOT item populator constant (BUG-112 fix).
            // 0xFF means no populator emitted — fall back to plain identifier assignment.
            const itemPopulatorRawIdx = bytecode[pc + 10] ?? 0xFF;
            const itemPopulatorConst  = itemPopulatorRawIdx !== 0xFF ? constants[itemPopulatorRawIdx] : null;

            const parentElem  = this.getRegister(parentReg, registers);
            const iterExpr    = constants[iterIdx];
            const itemName    = constants[itemNameIdx] as string;
            const indexName   = idxNameIdx !== 0xFF ? constants[idxNameIdx] as string : null;
            const keyExpr     = keyIdx !== 0xFF ? constants[keyIdx] : null;
            const bodyMod     = constants[bodyIdx];
            const depsRaw     = constants[depsIdx];
            const deps        = new Set<string>(Array.isArray(depsRaw) ? depsRaw : []);
            const forCacheRef: { cache: ItemRecord[] } = { cache: [] };

            /**
             * Populate a child scope with the current item and index.
             * BUG-112: prefer the AOT populator emitted by the compiler from the retained
             * Acorn pattern AST — no runtime string scanning needed.
             * Falls back to a plain identifier assignment for hand-crafted/legacy modules.
             */
            const doPopulate = (childScope: Record<string, any>, itemVal: any, indexVal: number): void => {
              if (itemPopulatorConst) {
                const populate = evaluateExpression(itemPopulatorConst, childScope, vm.declaredVars);
                if (typeof populate === 'function') {
                  populate(itemVal, indexVal);
                  return;
                }
              }
              if (itemName !== '__proto__' && itemName !== 'constructor' && itemName !== 'prototype') {
                childScope[itemName] = itemVal;
              }
              if (indexName && indexName !== '__proto__' && indexName !== 'constructor' && indexName !== 'prototype') {
                childScope[indexName] = indexVal;
              }
            };

            // iterableDeps: variables whose change requires full list reconciliation.
            // Read directly from the compiler-emitted iterDepsIdx constant — no heuristics.
            const iterableDeps = new Set<string>();
            if (iterDepsIdx !== 0xFF) {
              const iterDepsRaw = constants[iterDepsIdx];
              if (Array.isArray(iterDepsRaw)) {
                for (let d = 0; d < iterDepsRaw.length; d++) {
                  iterableDeps.add(iterDepsRaw[d] as string);
                }
              }
            } else {
              // Legacy fallback: for modules compiled before iterDepsIdx was introduced.
              // Try to read deps from iterExpr.deps (set by addExpressionConstant).
              if (iterExpr && Array.isArray(iterExpr.deps)) {
                for (let d = 0; d < iterExpr.deps.length; d++) {
                  iterableDeps.add(iterExpr.deps[d]!);
                }
              }
              if (keyExpr && Array.isArray(keyExpr.deps)) {
                for (let d = 0; d < keyExpr.deps.length; d++) {
                  iterableDeps.add(keyExpr.deps[d]!);
                }
              }
              // If neither expression has .deps metadata (e.g. hand-crafted test modules),
              // conservatively treat all registered deps as iterable deps so any state change
              // still triggers full reconciliation (safe, preserves backward-compatibility).
              if (iterableDeps.size === 0 && deps.size > 0) {
                for (const d of deps) {
                  iterableDeps.add(d);
                }
              }
            }

            // Pre-build a variable→positions map from bodyMod.reactiveBindings so
            // patchRowsForChangedVars can look up affected PCs in O(1) per variable.
            const bodyBindingsMap = new Map<string, number[]>();
            if (bodyMod && bodyMod.reactiveBindings) {
              for (let b = 0; b < bodyMod.reactiveBindings.length; b++) {
                const binding = bodyMod.reactiveBindings[b]!;
                const v = binding.name;
                const existing = bodyBindingsMap.get(v);
                if (existing) {
                  existing.push(...(binding.positions as number[]));
                } else {
                  bodyBindingsMap.set(v, [...(binding.positions as number[])]);
                }
              }
            }

            const startAnchor = this.cursor ? this.cursor.claimComment('for', doc) : doc.createComment('for');
            if (!startAnchor.parentNode || startAnchor.parentNode !== parentElem) {
              parentElem.appendChild(startAnchor);
            }

            let actualEndAnchor: Comment = !this.cursor ? doc.createComment('/for') : (null as any);
            if (actualEndAnchor) {
              parentElem.appendChild(actualEndAnchor);
            }

            const vm = this;
            const removeItem = (record: ItemRecord) => {
              if (record.childRegions && record.childRegions.length > 0) {
                for (const r of record.childRegions) {
                  vm.removeRegion(r);
                }
                record.childRegions = [];
              }
              if (record.nodes) {
                for (const node of record.nodes) {
                  vm.unmountSubtree(node);
                }
              }
              if (record.registers) {
                record.registers.fill(null);
                record.registers = undefined;
              }
            };

            const renderFor = () => {
              const rawIter = evaluateExpression(iterExpr, scope, vm.declaredVars);
              const items = resolveIterable(rawIter);

              reconcileKeyedList(
                (actualEndAnchor && actualEndAnchor.parentNode) || parentElem,
                actualEndAnchor,
                forCacheRef,
                items,
                (itemVal, indexVal) => {
                  if (keyExpr) {
                    const itemScope = Object.create(scope);
                    doPopulate(itemScope, itemVal, indexVal);
                    return evaluateExpression(keyExpr, itemScope, vm.declaredVars);
                  }
                  return indexVal;
                },
                (itemVal, indexVal, refNode) => {
                  const childScope = Object.create(scope);
                  doPopulate(childScope, itemVal, indexVal);

                  const { fragment: frag, createdRegions: childRegions, registers: rowRegisters } = vm.runSubModule(bodyMod, childScope);
                  const nodes: Node[] = (frag as any)?.__drift_nodes__
                    ? (frag as any).__drift_nodes__
                    : frag
                      ? frag.nodeType === 11
                        ? Array.from(frag.childNodes)
                        : [frag]
                      : [];

                  if (frag && (!vm.cursor || (frag.childNodes && frag.childNodes.length > 0))) {
                    if (refNode && refNode.parentNode) {
                      refNode.parentNode.insertBefore(frag, refNode);
                    } else {
                      parentElem.appendChild(frag);
                    }
                  }

                  const itemKey = keyExpr
                    ? evaluateExpression(keyExpr, childScope, vm.declaredVars)
                    : indexVal;

                  return {
                    key: itemKey,
                    nodes,
                    childRegions,
                    itemVal,
                    indexVal,
                    registers: rowRegisters,
                    scope: childScope,
                  };
                },
                (record, itemVal, indexVal) => {
                  const isObject = (val: any) => val && typeof val === 'object' && val !== null;
                  const itemsEqual = (a: any, b: any) => {
                    if (a === b) return true;
                    if (!isObject(a) || !isObject(b)) return false;
                    const keysA = Object.keys(a);
                    const keysB = Object.keys(b);
                    if (keysA.length !== keysB.length) return false;
                    for (const k of keysA) {
                      if (a[k] !== b[k]) return false;
                    }
                    return true;
                  };

                  const childScope = record.scope || Object.create(scope);
                  doPopulate(childScope, itemVal, indexVal);
                  record.scope = childScope;

                  const equal = itemsEqual(record.itemVal, itemVal) && (!indexName || record.indexVal === indexVal);
                  record.itemVal = itemVal;
                  record.indexVal = indexVal;

                  if (record.registers) {
                    vm.updateRowRegisters(bodyMod, childScope, record.registers, equal ? undefined : record.childRegions);
                  }
                },
                removeItem
              );
            };
            renderFor();

            /**
             * Fast-path per-row patch for outer-scope variable changes that affect row
             * expressions but do NOT change the list structure (no reconciliation needed).
             *
             * For each changed variable, looks up the exact bytecode positions in bodyMod
             * via bodyBindingsMap (pre-built from bodyMod.reactiveBindings) and directly
             * dispatches executeFrom at those PCs on each row's persistent register frame.
             * This mirrors how triggerUpdates works at the component level — no pre-evaluation
             * diff pass, no double-work. The SET_ATTR / INTERPOLATE_TEXT opcodes themselves
             * already perform idempotent no-op checks (attribute value === new value, etc.).
             */
            const patchRowsForChangedVars = (changedVars: ReadonlySet<string>) => {
              // Collect the set of bytecode PCs to execute across the body module for
              // the variables that actually changed.
              const targetPcs = new Set<number>();
              for (const varName of changedVars) {
                const positions = bodyBindingsMap.get(varName);
                if (positions) {
                  for (let p = 0; p < positions.length; p++) {
                    targetPcs.add(positions[p]!);
                  }
                }
              }

              if (targetPcs.size === 0) return;

              const cache = forCacheRef.cache;
              for (let i = 0; i < cache.length; i++) {
                const record = cache[i]!;
                if (!record.registers || !record.scope) continue;

                // Execute each affected PC directly on this row's register frame.
                // Matches the pattern in triggerUpdates / updateRowRegisters but scoped
                // to only the variables that changed.
                for (const targetPc of targetPcs) {
                  vm.executeFrom(targetPc, bodyMod.bytecode, bodyMod.constants, record.scope, VMMode.UPDATE, record.registers);
                }

                // Forward changedVars to any nested reactive regions (nested @if / @for)
                // within this row so they can perform their own fast-path updates.
                if (record.childRegions && record.childRegions.length > 0) {
                  for (let j = 0; j < record.childRegions.length; j++) {
                    const child = record.childRegions[j]!;
                    if (child && typeof child.reRender === 'function') {
                      for (const dep of child.deps) {
                        if (changedVars.has(dep)) {
                          child.reRender(changedVars);
                          break;
                        }
                      }
                    }
                  }
                }
              }
            };

            if (this.cursor) {
              actualEndAnchor = this.cursor.claimComment('/for', doc);
            }
            if (!actualEndAnchor.parentNode || actualEndAnchor.parentNode !== parentElem) {
              parentElem.appendChild(actualEndAnchor);
            }

            const forRegion: ReactiveRegion = {
              type: 'for',
              deps,
              reRender: (changedVars?: ReadonlySet<string>) => {
                // If no changedVars hint, or any iterable-source variable changed,
                // run full reconciliation. Otherwise, fast-patch only affected rows.
                let needsReconcile = !changedVars;
                if (changedVars) {
                  for (const dep of iterableDeps) {
                    if (changedVars.has(dep)) {
                      needsReconcile = true;
                      break;
                    }
                  }
                }

                if (needsReconcile) {
                  renderFor();
                } else if (changedVars) {
                  patchRowsForChangedVars(changedVars);
                }
              },
              parentNode: parentElem,
              startAnchor,
              endAnchor: actualEndAnchor,
            };
            this.registerRegion(forRegion);

            // opcode(1) + 10 operands (parentReg iterIdx itemNameIdx idxNameIdx keyIdx bodyIdx depsIdx iterDepsIdx rowDepsIdx itemPopulatorIdx)
            pc += 11;
            break;
          }

          case Opcode.REACTIVE_ASYNC: {
            const parentReg            = bytecode[pc + 1]!;
            const promiseIdx           = bytecode[pc + 2]!;
            const aliasIdx             = bytecode[pc + 3]!;
            const bodyIdx              = bytecode[pc + 4]!;
            const fallbackIdx          = bytecode[pc + 5]!;
            const catchIdx             = bytecode[pc + 6]!;
            const depsIdx              = bytecode[pc + 7]!;
            const aliasPopulatorRawIdx = bytecode[pc + 8] ?? 0xFF;
            const aliasPopulatorConst  = aliasPopulatorRawIdx !== 0xFF ? constants[aliasPopulatorRawIdx] : null;

            const parentElem = this.getRegister(parentReg, registers);
            const promiseExpr = constants[promiseIdx];
            const alias = constants[aliasIdx] as string;
            const bodyMod = constants[bodyIdx];
            const fallbackMod = fallbackIdx !== 0xFF ? constants[fallbackIdx] : null;
            const catchData = catchIdx !== 0xFF ? constants[catchIdx] as { errorVar?: string; module: CompiledModule } : null;
            const depsRaw = constants[depsIdx];
            const deps = new Set<string>(Array.isArray(depsRaw) ? depsRaw : []);

            const startAnchor = this.cursor ? this.cursor.claimComment('drift-async', doc) : doc.createComment('drift-async');
            if (!startAnchor.parentNode || startAnchor.parentNode !== parentElem) {
              parentElem.appendChild(startAnchor);
            }

            let actualEndAnchor: Comment = !this.cursor ? doc.createComment('/drift-async') : (null as any);
            if (actualEndAnchor) {
              parentElem.appendChild(actualEndAnchor);
            }

            const vm = this;
            let childRegions: ReactiveRegion[] = [];
            let asyncRegion: ReactiveRegion | null = null;
            let currentPromiseToken = 0;

            const doPopulateAsync = (childScope: Record<string, any>, val: any): void => {
              if (aliasPopulatorConst) {
                const populate = evaluateExpression(aliasPopulatorConst, childScope, vm.declaredVars);
                if (typeof populate === 'function') {
                  populate(val, 0);
                  return;
                }
              }
              if (alias && alias !== '__proto__' && alias !== 'constructor' && alias !== 'prototype') {
                childScope[alias] = val;
              }
            };

            const clearAsyncContent = () => {
              for (const r of childRegions) {
                vm.removeRegion(r);
              }
              childRegions = [];
              if (actualEndAnchor && startAnchor.parentNode) {
                clearBetweenAnchors(startAnchor, actualEndAnchor, vm);
              }
            };

            const mountSubTree = (subMod: CompiledModule, subScope: Record<string, any>) => {
              clearAsyncContent();
              const { fragment, createdRegions } = vm.runSubModule(subMod, subScope);
              childRegions = createdRegions;
              if (fragment) {
                if (actualEndAnchor && actualEndAnchor.parentNode) {
                  actualEndAnchor.parentNode.insertBefore(fragment, actualEndAnchor);
                } else {
                  parentElem.appendChild(fragment);
                }
              }
              if (asyncRegion) {
                asyncRegion.childRegions = childRegions;
              }
            };

            const renderAsync = () => {
              const promiseToken = ++currentPromiseToken;
              const rawPromise = evaluateExpression(promiseExpr, scope, vm.declaredVars);

              if (rawPromise && typeof (rawPromise as any).then === 'function') {
                if (fallbackMod) {
                  const fallbackScope = Object.create(scope);
                  mountSubTree(fallbackMod, fallbackScope);
                } else {
                  clearAsyncContent();
                }

                (rawPromise as Promise<any>).then(
                  (resolvedVal) => {
                    if (vm.isUnmounted || currentPromiseToken !== promiseToken) return;
                    const bodyScope = Object.create(scope);
                    doPopulateAsync(bodyScope, resolvedVal);
                    mountSubTree(bodyMod, bodyScope);
                  },
                  (err) => {
                    if (vm.isUnmounted || currentPromiseToken !== promiseToken) return;
                    if (catchData && catchData.module) {
                      const catchScope = Object.create(scope);
                      if (catchData.errorVar && catchData.errorVar !== '__proto__' && catchData.errorVar !== 'constructor') {
                        catchScope[catchData.errorVar] = err;
                      }
                      mountSubTree(catchData.module, catchScope);
                    } else {
                      clearAsyncContent();
                    }
                  }
                );
              } else {
                const bodyScope = Object.create(scope);
                doPopulateAsync(bodyScope, rawPromise);
                mountSubTree(bodyMod, bodyScope);
              }
            };

            renderAsync();

            if (this.cursor) {
              actualEndAnchor = this.cursor.claimComment('/drift-async', doc);
              if (!actualEndAnchor.parentNode || actualEndAnchor.parentNode !== parentElem) {
                parentElem.appendChild(actualEndAnchor);
              }
            }

            asyncRegion = {
              type: 'async',
              deps,
              reRender: () => {
                renderAsync();
              },
              childRegions,
              parentNode: parentElem,
              startAnchor,
              endAnchor: actualEndAnchor,
            };
            this.registerRegion(asyncRegion);

            // opcode(1) + 8 operands (parentReg promiseIdx aliasIdx bodyIdx fallbackIdx catchIdx depsIdx aliasPopulatorIdx)
            pc += 9;
            break;
          }

          default:
            throw new Error(`Unknown Opcode ${opcode} at PC ${pc}`);
        }
      }

      return this.mode === VMMode.MOUNT ? (this.getRegister(0, registers) as Node | null) : null;
    } finally {
      this.mode = prevMode;
    }
  }

  public execute(rawModule: CompiledModule, options: VMExecutionOptions = {}): Node | null {
    const module = (resolveComponentModule(rawModule) || rawModule) as CompiledModule;
    const doc = options.document || (typeof document !== 'undefined' ? document : null);
    if (!doc) {
      throw new Error('DriftClientVM requires a DOM Document context to execute.');
    }

    this.doc = doc;
    this.reactiveRegions.clear();
    this.reactiveRegionsIndex.clear();
    this.nodeToRegions.clear();

    if (options.cursor) {
      this.cursor = options.cursor;
    } else if (options.hydrate && options.container) {
      this.cursor = new HydrationCursor(options.container, doc);
    } else {
      this.cursor = null;
    }

    const parentOptionsScope = options.scope || null;
    const scope: Record<string, any> = Object.assign(
      Object.create(parentOptionsScope),
      module.scope
    );
    Object.defineProperty(scope, '__drift_mark_dirty__', {
      value: (name: string) => this.markDirty(name),
      writable: false,
      configurable: false,
      enumerable: false,
    });

    // Wire runtime primitive factories into component scope
    scope.state = state;
    scope.derived = derived;
    scope.derive = derived;
    scope.effect = effect;

    // Initialize props function / container on scope
    const rawProps = (parentOptionsScope && parentOptionsScope.props) || {};
    const propsFn = function(specOrDefaults?: any) {
      return props(specOrDefaults);
    };
    assignPropsToFn(propsFn, rawProps);
    scope.props = propsFn;

    this.scope = scope;
    this.module = module;
    this.declaredVars = new Set(module.declaredVars ?? []);
    this.pcLastValueCache.clear();

    this.reactiveBindingsMap.clear();
    this.typedBindingsMap.clear();
    if (module.reactiveBindings) {
      for (const b of module.reactiveBindings) {
        const v = b.name;
        const existing = this.reactiveBindingsMap.get(v);
        if (existing) {
          this.reactiveBindingsMap.set(v, [...existing, ...b.positions]);
        } else {
          this.reactiveBindingsMap.set(v, b.positions);
        }
        if (!this.typedBindingsMap.has(v)) {
          this.typedBindingsMap.set(v, []);
        }
        this.typedBindingsMap.get(v)!.push(b);
      }
    }

    this.depToDerived.clear();
    this.derivedCache.clear();
    this.clearEffects();

    if (module.effects && module.effects.length > 0) {
      for (const e of module.effects) {
        const runningEff: RunningEffect = {
          deps: e.deps,
          exprConst: module.constants[e.exprIdx],
          isDirty: true,
        };
        this.effects.push(runningEff);
        this.pendingEffects.add(runningEff);
        for (const dep of e.deps) {
          if (!this.depToEffects.has(dep)) {
            this.depToEffects.set(dep, []);
          }
          this.depToEffects.get(dep)!.push(runningEff);
        }
      }
    }

    if (module.derived && module.derived.length > 0) {
      for (const d of module.derived) {
        for (const dep of d.deps) {
          if (!this.depToDerived.has(dep)) {
            this.depToDerived.set(dep, []);
          }
          this.depToDerived.get(dep)!.push(d);
        }

        const exprConst = module.constants[d.exprIdx];
        const cacheEntry = {
          val: undefined,
          isDirty: true,
          exprConst,
        };
        this.derivedCache.set(d.name, cacheEntry);

        Object.defineProperty(scope, d.name, {
          get: () => {
            if (cacheEntry.isDirty) {
              cacheEntry.val = evaluateExpression(cacheEntry.exprConst, scope, this.declaredVars);
              cacheEntry.isDirty = false;
            }
            return cacheEntry.val;
          },
          enumerable: true,
          configurable: true,
        });
      }
    }

    this.registers.fill(undefined);

    pushActiveVM(this);
    try {
      const result = this.executeFrom(0, module.bytecode, module.constants, scope, VMMode.MOUNT);
      this.cursor = null;
      this.flushPendingEffects();
      try {
        if (typeof window !== 'undefined' && (window as any).__DRIFT_DEVTOOLS_GLOBAL_HOOK__) {
          (window as any).__DRIFT_DEVTOOLS_GLOBAL_HOOK__.registerVM(this);
        }
      } catch {}
      return result;
    } finally {
      popActiveVM();
    }
  }

  /**
   * Re-evaluates reactive bindings whose variables are in `changedVars`, updating the DOM in-place.
   * Also triggers re-render of reactive @if / @for regions whose deps intersect changedVars.
   */
  public triggerUpdates(changedVars: Set<string>): void {
    if (changedVars.size === 0) return;

    const allChangedVars = new Set<string>(changedVars);
    for (const varName of changedVars) {
      this.invalidateDerived(varName);
    }
    if (this.pendingDirtyVars.size > 0) {
      for (const dirtyVar of this.pendingDirtyVars) {
        allChangedVars.add(dirtyVar);
      }
      this.pendingDirtyVars.clear();
    }

    for (const varName of allChangedVars) {
      this.invalidateEffects(varName);
    }

    if (this.reactiveBindingsMap.size > 0 && this.module) {
      this.updatedPcs.clear();
      const orderedVars = this.getTopologicallyOrderedVars(allChangedVars);

      for (const varName of orderedVars) {
        const bindingList = this.typedBindingsMap.get(varName);
        if (bindingList && bindingList.length > 0) {
          for (const binding of bindingList) {
            if (binding.type === 'derived') {
              const cache = this.derivedCache.get(binding.name);
              if (cache) cache.isDirty = true;
            }

            for (const pc of binding.positions) {
              if (this.updatedPcs.has(pc)) continue;

              if (binding.type === 'property' && this.module) {
                const opcode = this.module.bytecode[pc];
                if (opcode === Opcode.INTERPOLATE_TEXT) {
                  const exprConst = this.module.constants[this.module.bytecode[pc + 2]!];
                  const newVal = evaluateExpression(exprConst, this.scope, this.declaredVars);
                  const prevVal = this.pcLastValueCache.get(pc);
                  if (prevVal !== undefined && Object.is(prevVal, newVal)) {
                    continue;
                  }
                  this.pcLastValueCache.set(pc, newVal);
                } else if (opcode === Opcode.SET_ATTR) {
                  const exprConst = this.module.constants[this.module.bytecode[pc + 3]!];
                  const newVal = evaluateExpression(exprConst, this.scope, this.declaredVars);
                  const prevVal = this.pcLastValueCache.get(pc);
                  if (prevVal !== undefined && Object.is(prevVal, newVal)) {
                    continue;
                  }
                  this.pcLastValueCache.set(pc, newVal);
                }
              }

              this.updatedPcs.add(pc);
              this.executeFrom(pc, this.module.bytecode, this.module.constants, this.scope, VMMode.UPDATE);
            }
          }
        } else {
          const positions = this.reactiveBindingsMap.get(varName);
          if (positions) {
            for (const pc of positions) {
              if (!this.updatedPcs.has(pc)) {
                this.updatedPcs.add(pc);
                this.executeFrom(pc, this.module.bytecode, this.module.constants, this.scope, VMMode.UPDATE);
              }
            }
          }
        }
      }
    }

    // 2. Re-render reactive @if / @for regions whose deps intersect changedVars in O(1) time
    const candidateRegions = new Set<ReactiveRegion>();
    for (const varName of allChangedVars) {
      const indexed = this.reactiveRegionsIndex.get(varName);
      if (indexed) {
        for (const region of indexed) {
          candidateRegions.add(region);
        }
      }
    }

    for (const region of candidateRegions) {
      if (this.reactiveRegions.has(region)) {
        region.reRender(allChangedVars);
      }
    }

    if (this.pendingEffects.size > 0) {
      this.flushPendingEffects();
    }
  }

  private getTopologicallyOrderedVars(vars: Set<string>): string[] {
    const stateVars: string[] = [];
    const derivedVars: string[] = [];

    for (const v of vars) {
      if (this.depToDerived.has(v) || this.derivedCache.has(v)) {
        derivedVars.push(v);
      } else {
        stateVars.push(v);
      }
    }

    if (derivedVars.length <= 1) {
      return [...stateVars, ...derivedVars];
    }

    const sorted: string[] = [];
    const visited = new Set<string>();

    const visit = (name: string, ancestors: Set<string>) => {
      if (visited.has(name) || ancestors.has(name)) return;
      ancestors.add(name);

      const dBinding = this.module?.derived?.find((d) => d.name === name);
      if (dBinding && dBinding.deps) {
        for (const dep of dBinding.deps) {
          if (derivedVars.includes(dep)) {
            visit(dep, ancestors);
          }
        }
      }

      ancestors.delete(name);
      visited.add(name);
      sorted.push(name);
    };

    for (const d of derivedVars) {
      visit(d, new Set());
    }

    return [...stateVars, ...sorted];
  }
}

/**
 * Mounts a compiled Drift component into an HTMLElement container.
 */
export function mount(component: CompiledModule, container: HTMLElement, options: VMExecutionOptions = {}): DriftClientVM {
  const vm = new DriftClientVM();
  const node = vm.execute(component, options);
  if (node != null) {
    container.appendChild(node);
  }
  return vm;
}

/**
 * Hydrates pre-rendered SSR HTML inside an HTMLElement container.
 */
export function hydrate(component: CompiledModule, container: HTMLElement, options: VMExecutionOptions = {}): DriftClientVM {
  const vm = new DriftClientVM();
  vm.execute(component, { ...options, container, hydrate: true });
  return vm;
}

export * from "../types/index.js";
export * from "./selective.js";
export { HydrationCursor } from "./hydration.js";
export {
  createContext,
  provide,
  inject,
  provideContext,
  injectContext,
  effect,
  onMount,
  onUnmount,
  state,
  derived,
  props,
  type Context,
};

