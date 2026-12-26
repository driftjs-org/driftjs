import { describe, it, expect } from 'vitest';
import { DriftClientVM } from '../src/index.js';
import { compile } from '../../compiler/src/index.js';

describe('props() Component Props Contract (Milestone 2)', () => {
  it('supplies default fallback values when props are not provided', () => {
    const sfc = `
      <script>
        const p = props({
          title: 'Default Title',
          count: 0,
        });
      </script>
      <div class="card">
        <h1>{p.title}</h1>
        <span class="count">{p.count}</span>
      </div>
    `;

    const module = compile(sfc);
    const vm = new DriftClientVM();
    const root = vm.execute(module, { document }) as HTMLElement;

    expect(root.querySelector('h1')?.textContent).toBe('Default Title');
    expect(root.querySelector('.count')?.textContent).toBe('0');
  });

  it('overrides defaults with parent supplied props', () => {
    const sfc = `
      <script>
        const p = props({
          title: 'Fallback',
          theme: 'dark',
        });
      </script>
      <div class={'theme-' + p.theme}>
        <h1>{p.title}</h1>
      </div>
    `;

    const module = compile(sfc);
    const vm = new DriftClientVM();
    const root = vm.execute(module, {
      document,
      scope: {
        props: {
          title: 'Custom Title',
        },
      },
    }) as HTMLElement;

    expect(root.querySelector('h1')?.textContent).toBe('Custom Title');
    expect(root.querySelector('div')?.className).toBe('theme-dark');
  });

  it('guarantees props immutability (frozen object)', () => {
    const sfc = `
      <script>
        const p = props({ count: 5 });
        let threwError = state(false);
        try {
          p.count = 10;
        } catch {
          threwError = true;
        }
      </script>
      <div>{p.count}</div>
    `;

    const module = compile(sfc);
    const vm = new DriftClientVM();
    const root = vm.execute(module, { document }) as HTMLElement;

    expect(Object.isFrozen(vm.scope.p)).toBe(true);
    expect(root.textContent).toBe('5');
  });
});
