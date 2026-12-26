import { describe, it, expect } from 'vitest';
import { renderToString, DriftServerVM } from '../src/index.js';
import { compile } from 'driftjs-compiler';

describe('DriftServerVM Reactivity & State Primitives (Milestone 2)', () => {
  it('synchronously evaluates state() and mutations during SSR', () => {
    const sfc = `
      <script>
        let count = state(10);
        count += 5;
      </script>
      <div>
        <span class="count">{count}</span>
      </div>
    `;

    const module = compile(sfc);
    const html = renderToString(module);
    expect(html).toBe('<div><span class="count">15</span></div>');
  });

  it('synchronously evaluates derived() computations in SSR', () => {
    const sfc = `
      <script>
        let count = state(7);
        let double = derived(() => count * 2);
        let quadruple = derived(() => double * 2);
      </script>
      <div class="result">
        <span>{double}</span>
        <span>{quadruple}</span>
      </div>
    `;

    const module = compile(sfc);
    const html = renderToString(module);
    expect(html).toBe('<div class="result"><span>14</span><span>28</span></div>');
  });

  it('bypasses and ignores client-only effect() execution during SSR', () => {
    let effectRan = false;
    const sfc = `
      <script>
        let status = state('server-rendered');
        effect(() => {
          status = 'client-mutated';
        });
      </script>
      <p>{status}</p>
    `;

    const module = compile(sfc);
    const html = renderToString(module);
    expect(html).toBe('<p>server-rendered</p>');
  });

  it('provides default fallback values for unsupplied component props() in SSR', () => {
    const sfc = `
      <script>
        const p = props({
          title: 'Default Card',
          count: 0,
        });
      </script>
      <div class="card">
        <h1>{p.title}</h1>
        <span>{p.count}</span>
      </div>
    `;

    const module = compile(sfc);
    const html = renderToString(module);
    expect(html).toBe('<div class="card"><h1>Default Card</h1><span>0</span></div>');
  });

  it('overrides default props when parent supplies them via SSR options', () => {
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
    const html = renderToString(module, {
      props: {
        title: 'SSR Provided Title',
      },
    });
    expect(html).toBe('<div class="theme-dark"><h1>SSR Provided Title</h1></div>');
  });

  it('passes props across mounted component sub-modules with fallback defaults in SSR', () => {
    const childSfc = `
      <script>
        const p = props({
          name: 'Guest',
          role: 'Viewer',
        });
      </script>
      <div class="user">
        <span class="name">{p.name}</span>
        <span class="role">{p.role}</span>
      </div>
    `;
    const childModule = compile(childSfc);

    const parentSfc = `
      <script>
        let UserBadge = state(ChildComponent);
      </script>
      <main>
        <UserBadge name="Alice" />
      </main>
    `;
    const parentModule = compile(parentSfc);

    const html = renderToString(parentModule, {
      scope: {
        ChildComponent: childModule,
      },
    });

    expect(html).toBe('<main><div class="user"><span class="name">Alice</span><span class="role">Viewer</span></div></main>');
  });
});
