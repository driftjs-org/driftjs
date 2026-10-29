import { describe, it, expect } from 'vitest';
import { DriftClientVM } from '../src/index.js';
import { compile } from '../../compiler/src/index.js';

describe('state() Reactive State Primitives (Milestone 2)', () => {
  it('updates atomic state cells in-place via natural mutations (count++)', async () => {
    const sfc = `
      <script>
        let count = state(0);

        function increment() {
          count++;
        }
      </script>
      <div>
        <span class="count">{count}</span>
        <button id="btn-inc" onclick={increment}>+1</button>
      </div>
    `;

    const module = compile(sfc);
    const vm = new DriftClientVM();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = vm.execute(module, { document });
    if (root) container.appendChild(root);

    const span = container.querySelector('.count');
    expect(span?.textContent).toBe('0');

    // Initial DOM text node reference for identity check
    const textNode = span?.firstChild;

    // Mutate state via click
    const btn = container.querySelector('#btn-inc') as HTMLButtonElement;
    btn.click();

    // Wait for microtask batch flush
    await new Promise((r) => setTimeout(r, 10));

    expect(span?.textContent).toBe('1');
    // Ensure in-place node update (node identity preserved)
    expect(span?.firstChild).toBe(textNode);

    vm.unmount();
    document.body.removeChild(container);
  });

  it('supports compound assignments and member mutations (count += 5, user.name = "Bob")', async () => {
    const sfc = `
      <script>
        let count = state(10);
        let user = state({ name: 'Alice', age: 25 });

        function updateAll() {
          count += 5;
          user.name = 'Bob';
          user.age++;
        }
      </script>
      <div>
        <span class="count">{count}</span>
        <span class="name">{user.name}</span>
        <span class="age">{user.age}</span>
        <button id="btn-update" onclick={updateAll}>Update</button>
      </div>
    `;

    const module = compile(sfc);
    const vm = new DriftClientVM();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = vm.execute(module, { document });
    if (root) container.appendChild(root);

    expect(container.querySelector('.count')?.textContent).toBe('10');
    expect(container.querySelector('.name')?.textContent).toBe('Alice');
    expect(container.querySelector('.age')?.textContent).toBe('25');

    const btn = container.querySelector('#btn-update') as HTMLButtonElement;
    btn.click();

    await new Promise((r) => setTimeout(r, 10));

    expect(container.querySelector('.count')?.textContent).toBe('15');
    expect(container.querySelector('.name')?.textContent).toBe('Bob');
    expect(container.querySelector('.age')?.textContent).toBe('26');

    vm.unmount();
    document.body.removeChild(container);
  });

  it('verifies non-reactive local variables do not trigger updates or bindings', async () => {
    const sfc = `
      <script>
        let count = state(0);
        let nonReactive = 100;

        function mutateNonReactive() {
          nonReactive++;
        }

        function mutateState() {
          count++;
        }
      </script>
      <div>
        <span class="count">{count}</span>
        <span class="static">{nonReactive}</span>
        <button id="btn-static" onclick={mutateNonReactive}>Mutate Static</button>
        <button id="btn-state" onclick={mutateState}>Mutate State</button>
      </div>
    `;

    const module = compile(sfc);
    // nonReactive should NOT be in module.reactiveBindings
    const nonReactiveBinding = module.reactiveBindings?.find((b) => b.name === 'nonReactive');
    expect(nonReactiveBinding).toBeUndefined();

    const vm = new DriftClientVM();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = vm.execute(module, { document });
    if (root) container.appendChild(root);

    expect(container.querySelector('.count')?.textContent).toBe('0');
    expect(container.querySelector('.static')?.textContent).toBe('100');

    // Mutate static variable
    const btnStatic = container.querySelector('#btn-static') as HTMLButtonElement;
    btnStatic.click();
    await new Promise((r) => setTimeout(r, 10));

    // Static DOM text does NOT re-render
    expect(container.querySelector('.static')?.textContent).toBe('100');
    expect(container.querySelector('.count')?.textContent).toBe('0');

    vm.unmount();
    document.body.removeChild(container);
  });
});
