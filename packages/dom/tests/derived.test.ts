import { describe, it, expect } from 'vitest';
import { DriftClientVM } from '../src/index.js';
import { compile } from '../../compiler/src/index.js';

describe('derive() Computed / Derived State VM Reactivity', () => {
  it('renders and reactively updates derived state from direct expressions', async () => {
    const sfc = `
      <script>
        let count = state(2);
        let double = derive(count * 2);
        let quad = derive(double * 2);

        function increment() {
          count++;
        }
      </script>
      <div>
        <span class="count">{count}</span>
        <span class="double">{double}</span>
        <span class="quad">{quad}</span>
        <button id="inc-btn" onclick={increment}>+1</button>
      </div>
    `;

    const module = compile(sfc);
    const vm = new DriftClientVM();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = vm.execute(module, { document });
    if (root) container.appendChild(root);

    expect(container.querySelector('.count')?.textContent).toBe('2');
    expect(container.querySelector('.double')?.textContent).toBe('4');
    expect(container.querySelector('.quad')?.textContent).toBe('8');

    // Trigger state update
    const btn = container.querySelector('#inc-btn') as HTMLButtonElement;
    btn.click();

    // Wait for microtask batch flush
    await new Promise((r) => setTimeout(r, 10));

    expect(container.querySelector('.count')?.textContent).toBe('3');
    expect(container.querySelector('.double')?.textContent).toBe('6');
    expect(container.querySelector('.quad')?.textContent).toBe('12');

    vm.unmount();
    document.body.removeChild(container);
  });

  it('supports function block derive(() => { ... }) with multi-step logic', async () => {
    const sfc = `
      <script>
        let score = state(75);
        let grade = derive(() => {
          if (score >= 90) return 'A';
          if (score >= 80) return 'B';
          if (score >= 70) return 'C';
          return 'F';
        });

        function boost() {
          score = 95;
        }
      </script>
      <div>
        <span class="score">{score}</span>
        <span class="grade">{grade}</span>
        <button id="boost-btn" onclick={boost}>Boost</button>
      </div>
    `;

    const module = compile(sfc);
    const vm = new DriftClientVM();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = vm.execute(module, { document });
    if (root) container.appendChild(root);

    expect(container.querySelector('.score')?.textContent).toBe('75');
    expect(container.querySelector('.grade')?.textContent).toBe('C');

    const btn = container.querySelector('#boost-btn') as HTMLButtonElement;
    btn.click();

    await new Promise((r) => setTimeout(r, 10));

    expect(container.querySelector('.score')?.textContent).toBe('95');
    expect(container.querySelector('.grade')?.textContent).toBe('A');

    vm.unmount();
    document.body.removeChild(container);
  });

  it('allows reading derived variables directly inside script functions', () => {
    const sfc = `
      <script>
        let count = state(10);
        let double = derive(count * 2);

        function getSummary() {
          return 'double is ' + double;
        }
      </script>
      <div>{getSummary()}</div>
    `;

    const module = compile(sfc);
    const vm = new DriftClientVM();
    const root = vm.execute(module, { document }) as HTMLElement;

    expect(root.textContent).toBe('double is 20');
    vm.unmount();
  });

  it('lazily caches derived calculations and only re-evaluates when dependencies change', async () => {
    (globalThis as any).evalCount = 0;
    const sfc = `
      <script>
        let count = state(1);
        let other = state(100);
        let expensive = derive(() => {
          globalThis.evalCount = (globalThis.evalCount || 0) + 1;
          return count * 10;
        });

        function changeOther() {
          other++;
        }

        function changeCount() {
          count++;
        }
      </script>
      <div>
        <span class="exp">{expensive}</span>
        <button class="btn-other" onclick={changeOther}>Other</button>
        <button class="btn-count" onclick={changeCount}>Count</button>
      </div>
    `;

    const module = compile(sfc);
    const vm = new DriftClientVM();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = vm.execute(module, { document });
    if (root) container.appendChild(root);

    expect(container.querySelector('.exp')?.textContent).toBe('10');
    expect((globalThis as any).evalCount).toBe(1);

    // Reading scope.expensive again uses cached value
    const read1 = vm.scope.expensive;
    expect(read1).toBe(10);
    expect((globalThis as any).evalCount).toBe(1);

    // Changing unrelated variable 'other' does NOT invalidate expensive
    const btnOther = container.querySelector('.btn-other') as HTMLButtonElement;
    btnOther.click();
    await new Promise((r) => setTimeout(r, 10));

    expect((globalThis as any).evalCount).toBe(1);

    // Changing dependent variable 'count' invalidates and recalculates
    const btnCount = container.querySelector('.btn-count') as HTMLButtonElement;
    btnCount.click();
    await new Promise((r) => setTimeout(r, 10));

    expect(container.querySelector('.exp')?.textContent).toBe('20');
    expect((globalThis as any).evalCount).toBe(2);

    vm.unmount();
    document.body.removeChild(container);
  });

  it('updates child component derive() computation when incoming parent props change', async () => {
    const childComponent = {
      bytecode: new Uint32Array([
        1, 0, 0, // CREATE_ELEMENT, 0, tagIdx 0 ('span')
        7, 1, 1, // INTERPOLATE_TEXT, 1, exprIdx 1 ('doubled')
        0, // RETURN
        4, 0, 1, // APPEND_CHILD, 0, 1
      ]),
      constants: [
        'span',
        { __drift_fn__: '(scope) => scope.doubled' },
        { __drift_fn__: '(scope) => scope.multiplier * 2' },
      ],
      reactiveBindings: [
        { name: 'doubled', type: 'derived', positions: [3] },
      ],
      derived: [
        { name: 'doubled', deps: ['multiplier'], exprIdx: 2 },
      ],
      declaredVars: ['doubled', 'multiplier'],
      scope: {},
    };

    const parentComponent = {
      bytecode: new Uint32Array([
        15, 0, 0, 1, // MOUNT_COMPONENT, 0, compIdx 0, propsIdx 1
        0, // RETURN
      ]),
      constants: [
        'ChildComp',
        { __drift_props__: true, multiplier: { __drift_fn__: '(scope) => scope.factor' } },
      ],
      reactiveBindings: [
        { name: 'factor', type: 'variable', positions: [0] },
      ],
      declaredVars: ['ChildComp', 'factor'],
      scope: {
        ChildComp: childComponent,
        factor: 5,
      },
    };

    const vm = new DriftClientVM();
    const root = vm.execute(parentComponent as any, { document }) as HTMLElement;

    expect(root.textContent).toBe('10');

    (vm as any).scope.factor = 25;
    vm.triggerUpdates(new Set(['factor']));

    expect(root.textContent).toBe('50');
    vm.unmount();
  });

  it('memoizes computation across multiple template interpolations within the same cycle', async () => {
    const sfc = `
      <script>
        let count = state(2);
        let double = derived(() => count * 2);

        function inc() { count++; }
      </script>
      <div>
        <span class="first">{double}</span>
        <span class="second">{double}</span>
        <button id="btn" onclick={inc}>+1</button>
      </div>
    `;

    const module = compile(sfc);
    const vm = new DriftClientVM();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = vm.execute(module, { document });
    if (root) container.appendChild(root);

    expect(container.querySelector('.first')?.textContent).toBe('4');
    expect(container.querySelector('.second')?.textContent).toBe('4');

    const btn = container.querySelector('#btn') as HTMLButtonElement;
    btn.click();
    await new Promise((r) => setTimeout(r, 10));

    expect(container.querySelector('.first')?.textContent).toBe('6');
    expect(container.querySelector('.second')?.textContent).toBe('6');

    vm.unmount();
    document.body.removeChild(container);
  });

  it('supports multi-level derived dependency chains (a -> b -> c)', async () => {
    const sfc = `
      <script>
        let a = state(1);
        let b = derived(() => a * 10);
        let c = derived(() => b + 5);

        function update() { a++; }
      </script>
      <div>
        <span class="val">{c}</span>
        <button id="btn" onclick={update}>+1</button>
      </div>
    `;

    const module = compile(sfc);
    const vm = new DriftClientVM();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = vm.execute(module, { document });
    if (root) container.appendChild(root);

    expect(container.querySelector('.val')?.textContent).toBe('15');

    const btn = container.querySelector('#btn') as HTMLButtonElement;
    btn.click();
    await new Promise((r) => setTimeout(r, 10));

    expect(container.querySelector('.val')?.textContent).toBe('25');

    vm.unmount();
    document.body.removeChild(container);
  });

  it('Object.is bailout prevents redundant DOM mutations when property value is unchanged', async () => {
    const sfc = `
      <script>
        let user = state({ name: 'Alice', age: 30 });

        function updateAge() {
          user.age++;
        }
      </script>
      <div>
        <span class="name">{user.name}</span>
        <span class="age">{user.age}</span>
        <button id="btn" onclick={updateAge}>Age</button>
      </div>
    `;

    const module = compile(sfc);
    const vm = new DriftClientVM();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = vm.execute(module, { document });
    if (root) container.appendChild(root);

    const nameSpan = container.querySelector('.name');
    const nameTextNode = nameSpan?.firstChild;

    const btn = container.querySelector('#btn') as HTMLButtonElement;
    btn.click();
    await new Promise((r) => setTimeout(r, 10));

    expect(container.querySelector('.age')?.textContent).toBe('31');
    expect(container.querySelector('.name')?.textContent).toBe('Alice');
    expect(nameSpan?.firstChild).toBe(nameTextNode);

    vm.unmount();
    document.body.removeChild(container);
  });
});

