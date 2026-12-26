import type { CompiledModule } from 'driftjs-compiler';

declare module '*.drift' {
  const component: CompiledModule;
  export default component;
}

declare module '*?raw' {
  const rawCode: string;
  export default rawCode;
}

/**
 * Fine-grained reactive primitive globals available inside <script> blocks of .drift SFCs.
 * `state()` is the sole mechanism for registering reactive state.
 */
declare function state<T>(initialValue: T): T;
declare function derived<T>(computeFn: () => T): T;
declare function derive<T>(exprOrFn: T | (() => T)): T;
declare function effect(callback: () => void | (() => void) | Promise<any>): void;
declare function onMount(callback: () => void | (() => void) | Promise<any>): void;
declare function onUnmount(callback: () => void): void;

/**
 * Children slot fragment passed to this component from the caller.
 */
declare const children: any;

/**
 * Explicit attributes passed to this component; callable with defaults for validation.
 */
declare const props: (<T = Record<string, any>>(specOrDefaults?: T) => T) & Record<string, any>;

declare module '*?worker' {
  const workerConstructor: {
    new (): Worker;
  };
  export default workerConstructor;
}
