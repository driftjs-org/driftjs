// Ambient module declaration — lets TypeScript understand *.drift and *.css imports.
// The actual module is synthesised at build/serve time by driftjs-unplugin.

declare module '*.drift' {
  const component: import('driftjs-compiler').CompiledModule;
  export default component;
}

declare module '*.css';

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
