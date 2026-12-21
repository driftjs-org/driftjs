import { createContext } from 'driftjs-shared';

export interface BenchContextChannel<T> {
  getValue: () => T;
  setValue: (next: T) => void;
  subscribe: (fn: (val: T) => void) => () => void;
}

export function createContextChannel<T>(initial: T): BenchContextChannel<T> {
  let current = initial;
  const listeners = new Set<(val: T) => void>();

  return {
    getValue: () => current,
    setValue: (next: T) => {
      current = next;
      for (const fn of listeners) {
        fn(next);
      }
    },
    subscribe: (fn: (val: T) => void) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}

export const BenchDeepContext = createContext<BenchContextChannel<number>>(
  createContextChannel(0),
  'BenchDeepContext'
);

export const BenchThemeContext = createContext<BenchContextChannel<string>>(
  createContextChannel('default'),
  'BenchThemeContext'
);
