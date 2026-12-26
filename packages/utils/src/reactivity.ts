import { getActiveVM } from './context.js';

/**
 * Creates/registers a fine-grained reactive state cell value.
 * Reactivity is driven by compiler-injected `__drift_mark_dirty__(name)` calls;
 * the runtime value itself remains the plain JavaScript value for zero-unwrapping ergonomics.
 */
export function state<T>(initialValue: T): T {
  return initialValue;
}

/**
 * Creates a memoized derivation node.
 * At runtime, derived bindings are exposed as cached getters on the component scope;
 * this factory evaluates the computation for synchronous / SSR execution contexts.
 */
export function derived<T>(computeFn: () => T | any): T {
  return typeof computeFn === 'function' ? computeFn() : computeFn;
}

/**
 * Safely copies props properties onto the props() accessor function, guarding
 * against read-only function properties like 'name' and 'length'.
 */
export function assignPropsToFn(targetFn: any, source: any): void {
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
export function props<T = Record<string, any>>(specOrDefaults?: T): T {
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
 * Builds the callable `props` container installed on a component scope,
 * copying supplied props onto the callable for direct property access.
 */
export function createPropsFn(rawProps: any): (specOrDefaults?: any) => any {
  const propsFn = function (specOrDefaults?: any) {
    return props(specOrDefaults);
  };
  assignPropsToFn(propsFn, rawProps);
  return propsFn;
}
