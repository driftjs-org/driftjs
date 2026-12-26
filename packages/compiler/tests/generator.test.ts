import { describe, it, expect } from 'vitest';
import { compile, astToJS, analyzeExpression, extractIdentifiersFromAST, isPropertyAccess, DriftGenerator } from '../src/index.js';
import { Opcode } from '../types/index.js';
import {
  state,
  setScopeValue,
  inScopeChain,
  resolveIterable,
  getScopeValue,
  setScopeProp,
} from 'driftjs-shared';

describe('DriftGenerator', () => {
  it('generates fragment for empty templates', () => {
    const module = compile('');

    expect(module.constants).toEqual([]);
    expect(module.bytecode).toEqual([Opcode.CREATE_FRAGMENT, 0]);
  });

  it('generates direct root element for single top-level element', () => {
    const module = compile('<div>Hello World</div>');

    expect(module.constants).toContain('div');
    expect(module.constants).toContain('Hello World');

    const tagIdx = module.constants.indexOf('div');

    expect(module.bytecode[0]).toBe(Opcode.CREATE_ELEMENT);
    expect(module.bytecode[1]).toBe(0); // rootReg = 0
    expect(module.bytecode[2]).toBe(tagIdx);
  });

  it('generates fragment container for multiple top-level nodes', () => {
    const module = compile('<h1>Title</h1><p>Paragraph</p>');

    expect(module.bytecode[0]).toBe(Opcode.CREATE_FRAGMENT);
    expect(module.bytecode[1]).toBe(0); // fragment reg

    expect(module.constants).toContain('h1');
    expect(module.constants).toContain('p');
  });

  it('generates static, dynamic, and boolean attributes', () => {
    const module = compile('<input type="checkbox" checked data-id={id} />');

    expect(module.constants).toContain('type');
    expect(module.constants).toContain('checkbox');
    expect(module.constants).toContain('checked');
    expect(module.constants).toContain('data-id');

    // SET_ATTR opcode is present
    expect(module.bytecode).toContain(Opcode.SET_ATTR);
  });

  it('generates interpolated text and comments', () => {
    const module = compile('<!-- header --><div>{ user.name }</div>');

    expect(module.constants).toContain(' header ');
    expect(module.bytecode).toContain(Opcode.CREATE_COMMENT);
    expect(module.bytecode).toContain(Opcode.INTERPOLATE_TEXT);
  });

  it('generates REACTIVE_IF opcode for @if, @else if, and @else control flows', () => {
    const src = `@if isLoggedIn { <span>Welcome</span> } @else if isGuest { <span>Guest</span> } @else { <span>Login</span> }`;
    const module = compile(src);

    // Reactive encoding: emits REACTIVE_IF with sub-modules
    expect(module.bytecode).toContain(Opcode.REACTIVE_IF);

    // The condition AST, consequent sub-module, and deps array must all be in the constant pool
    const reactiveIfIdx = module.bytecode.indexOf(Opcode.REACTIVE_IF);
    expect(reactiveIfIdx).toBeGreaterThan(-1);

    // Operand layout: REACTIVE_IF parentReg condIdx consIdx altIdx depsIdx
    expect(module.bytecode.length).toBeGreaterThan(reactiveIfIdx + 5);
  });

  it('generates REACTIVE_FOR opcode for @for loop directives', () => {
    const src = `@for (item, index) in list { <li>{item}</li> }`;
    const module = compile(src);

    // Reactive encoding: emits REACTIVE_FOR with body sub-module
    expect(module.bytecode).toContain(Opcode.REACTIVE_FOR);

    const reactiveForIdx = module.bytecode.indexOf(Opcode.REACTIVE_FOR);
    expect(reactiveForIdx).toBeGreaterThan(-1);

    // Operand layout: REACTIVE_FOR parentReg iterIdx itemNameIdx indexNameIdx keyIdx bodyIdx depsIdx iterDepsIdx rowDepsIdx itemPopulatorIdx
    // The final operand is an AOT item-populator constant (BUG-112): retained from the
    // parsed Acorn pattern so the runtime never string-scans destructuring patterns.
    expect(module.bytecode.length).toBeGreaterThan(reactiveForIdx + 10);
  });

  it('generates bytecode for @switch, @case, and @default directives', () => {
    const src = `@switch role { @case "admin" { <p>Admin</p> } @default { <p>User</p> } }`;
    const module = compile(src);

    expect(module.bytecode).toContain(Opcode.REACTIVE_SWITCH);
  });

  it('generates REACTIVE_ASYNC opcode for @async directives with sub-modules', () => {
    const src = `
      @async loadUser(userId) as user {
        <h1>{user.name}</h1>
      } @fallback {
        <p>Loading...</p>
      } @catch err {
        <p class="error">{err.message}</p>
      }
    `;
    const module = compile(src);

    expect(module.bytecode).toContain(Opcode.REACTIVE_ASYNC);
    const asyncIdx = module.bytecode.indexOf(Opcode.REACTIVE_ASYNC);
    expect(asyncIdx).toBeGreaterThan(-1);

    // Operands: parentReg, promiseIdx, aliasIdx, bodyIdx, fallbackIdx, catchIdx, depsIdx, aliasPopulatorIdx
    // The final operand is an AOT alias-populator constant (BUG-115).
    expect(module.bytecode.length).toBeGreaterThan(asyncIdx + 8);
  });

  it('works end-to-end via compile() function', () => {
    const template = `
      <ul>
        @for (item, index) in list {
          <li key={index}>{item}</li>
        }
      </ul>
    `;
    const module = compile(template, false);

    expect(module.bytecode.length).toBeGreaterThan(0);
    expect(module.constants.length).toBeGreaterThan(0);
  });

  it('extracts imports metadata from script block', () => {
    const src = `<script>import Header from "./Header.drift";</script><div><Header /></div>`;
    const module = compile(src);

    expect(module.imports).toBeDefined();
    expect(module.imports).toHaveLength(1);
    expect(module.imports![0]).toEqual({
      localName: 'Header',
      source: './Header.drift',
      isDefault: true,
      isNamespace: false,
      importedName: undefined,
    });
    expect(module.declaredVars).toContain('Header');
  });

  it('extracts namespace and side-effect imports metadata from script block', () => {
    const src = `
      <script>
        import * as helpers from "./helpers";
        import "./theme.css";
      </script>
      <div>Test</div>
    `;
    const module = compile(src);

    expect(module.imports).toBeDefined();
    expect(module.imports).toHaveLength(2);
    expect(module.imports![0]).toEqual({
      localName: 'helpers',
      source: './helpers',
      isDefault: false,
      isNamespace: true,
      importedName: undefined,
    });
    expect(module.imports![1]).toEqual({
      localName: '',
      source: './theme.css',
      isDefault: false,
      isSideEffect: true,
    });
    expect(module.declaredVars).toContain('helpers');
  });

  it('generates propsSpec for component elements with static and dynamic attributes', () => {
    const src = `<script>import Header from "./Header.drift"; let count = state(5);</script><div><Header title="Drift" count={count} /></div>`;
    const module = compile(src);

    expect(module.declaredVars).toContain('Header');
    expect(module.declaredVars).toContain('count');

    const propsSpec = module.constants.find(
      (c) => typeof c === 'object' && c !== null && 'title' in c && 'count' in c
    );
    expect(propsSpec).toBeDefined();
    expect((propsSpec as any).title).toBe('Drift');
  });

  it('extracts destructured prop variables from script block', () => {
    const src = `<script>let { title = "Default", count = 0 } = props;</script><h1>{title}</h1>`;
    const module = compile(src);

    expect(module.declaredVars).toContain('title');
    expect(module.declaredVars).toContain('count');
  });

  it('packages consequent and alternate branches as separate sub-modules', () => {
    const mod = compile('@if flag { <i>A</i> } @else { <b>B</b> }');
    const ifPos = mod.bytecode.indexOf(Opcode.REACTIVE_IF);
    const consIdx = mod.bytecode[ifPos + 3]!;
    const altIdx = mod.bytecode[ifPos + 4]!;
    const consMod = mod.constants[consIdx] as any;
    const altMod = mod.constants[altIdx] as any;
    expect(Array.isArray(consMod.bytecode)).toBe(true);
    expect(Array.isArray(altMod.bytecode)).toBe(true);
    expect(consMod).not.toBe(altMod);
  });

  it('generates nested REACTIVE_IF inside consequent sub-module for nested @if', () => {
    const mod = compile('@if outer { @if inner { <b>yes</b> } } @else { <i>no</i> }');
    const ifPos = mod.bytecode.indexOf(Opcode.REACTIVE_IF);
    const consIdx = mod.bytecode[ifPos + 3]!;
    const consMod = mod.constants[consIdx] as any;
    expect(consMod.bytecode).toContain(Opcode.REACTIVE_IF);
  });

  it('correctly handles ArrayPattern in VariableDeclaration inside script block', () => {
    const src = `<script>const [a, b, c = 10, ...rest] = items;</script><div>{a}-{b}-{c}</div>`;
    const module = compile(src);

    expect(module.declaredVars).toContain('a');
    expect(module.declaredVars).toContain('b');
    expect(module.declaredVars).toContain('c');
    expect(module.declaredVars).toContain('rest');

    const scriptConst = module.constants.find((c) => typeof c === 'object' && c !== null && '__drift_fn__' in c);
    expect(scriptConst).toBeDefined();
    const fnStr = (scriptConst as any).__drift_fn__;
    expect(fnStr).not.toContain('"[ a, b, c = 10, ...rest ]"');
    expect(fnStr).toContain('"a"');
    expect(fnStr).toContain('"b"');
    expect(fnStr).toContain('"c"');
    expect(fnStr).toContain('"rest"');
  });

  it('correctly handles destructured object and rest parameters in functions and arrow functions', () => {
    const src = `
      <script>
        function formatUser({ name, role = "guest" }, ...extra) {
          return name + ":" + role + ":" + extra.join(",");
        }
        const calc = ([a, b = 2], ...rest) => a + b + rest.length;
      </script>
      <div>Test</div>
    `;
    const module = compile(src);

    const scriptConst = module.constants.find((c) => typeof c === 'object' && c !== null && '__drift_fn__' in c);
    expect(scriptConst).toBeDefined();
    const fnStr = (scriptConst as any).__drift_fn__;

    // Parameter names and rest arguments preserved
    expect(fnStr).toContain('...extra');
    expect(fnStr).toContain('...rest');
    // Function body should use local variable references for parameters
    expect(fnStr).not.toContain('scope["name"]');
    expect(fnStr).not.toContain('scope["extra"]');
    expect(fnStr).not.toContain('scope["rest"]');
  });

  it('correctly emits async modifier and await expressions in functions and arrow functions', () => {
    const src = `
      <script>
        async function fetchUser(id) {
          const res = await Promise.resolve({ id, name: "User" + id });
          return res;
        }
        const load = async (url) => {
          return await Promise.resolve(url);
        };
      </script>
      <div>Test</div>
    `;
    const module = compile(src);

    const scriptConst = module.constants.find((c) => typeof c === 'object' && c !== null && '__drift_fn__' in c);
    expect(scriptConst).toBeDefined();
    const fnStr = (scriptConst as any).__drift_fn__;

    expect(fnStr).toContain('async function fetchUser(id)');
    expect(fnStr).toContain('async (url) =>');
    expect(fnStr).toContain('await');
  });

  it('correctly generates code for try/catch/finally, throw, and switch/case statements', () => {
    const src = `
      <script>
        function runSafe(val) {
          try {
            switch (val) {
              case 1:
                return "one";
              case 2:
                return "two";
              default:
                throw new Error("unsupported");
            }
          } catch (err) {
            return "caught: " + err.message;
          } finally {
            let done = true;
          }
        }
      </script>
      <div>Test</div>
    `;
    const module = compile(src);

    const scriptConst = module.constants.find((c) => typeof c === 'object' && c !== null && '__drift_fn__' in c);
    expect(scriptConst).toBeDefined();
    const fnStr = (scriptConst as any).__drift_fn__;

    expect(fnStr).toContain('try {');
    expect(fnStr).toContain('switch (');
    expect(fnStr).toContain('case 1:');
    expect(fnStr).toContain('default:');
    expect(fnStr).toContain('throw new');
    expect(fnStr).toContain('catch (err)');
    expect(fnStr).toContain('finally {');
  });

  it('correctly generates code for class declarations with methods and properties', () => {
    const src = `
      <script>
        class Counter {
          count = 0;
          constructor(init = 0) {
            this.count = init;
          }
          inc() {
            this.count++;
          }
        }
      </script>
      <div>Test</div>
    `;
    const module = compile(src);

    expect(module.declaredVars).toContain('Counter');

    const scriptConst = module.constants.find((c) => typeof c === 'object' && c !== null && '__drift_fn__' in c);
    expect(scriptConst).toBeDefined();
    const fnStr = (scriptConst as any).__drift_fn__;

    expect(fnStr).toContain('class Counter');
    expect(fnStr).toContain('constructor(');
    expect(fnStr).toContain('inc()');
  });

  it('BUG-021: exhaustively extracts reactive dependencies from complex and modern ESTree expressions', () => {
    const src = `
      <script>
        let a = state(1);
        let b = state(2);
        let c = state(3);
        let d = state(4);
        let user = state({ profile: { name: 'Alice' } });
        let customTag = state((s) => s);
      </script>
      <div>
        { customTag\`prefix \${a} middle \${b} suffix\` }
        { c ?? (d ? user?.profile?.name : 'fallback') }
      </div>
    `;
    const module = compile(src);

    expect(module.reactiveBindings).toBeDefined();
    const boundVars = module.reactiveBindings!.map((b) => b.name);
    expect(boundVars).toContain('customTag');
    expect(boundVars).toContain('a');
    expect(boundVars).toContain('b');
    expect(boundVars).toContain('c');
    expect(boundVars).toContain('d');
    expect(boundVars).toContain('user');
  });

  it('BUG-026: extractBindingNames extracts identifiers across nested object/array destructuring, defaults, and rest elements', () => {
    const src = `
      <script>
        const { a, b: { c = 10, d: [e, ...f] } = {}, ...restObj } = complexSource;
      </script>
      <div>{a}</div>
    `;
    const module = compile(src);

    expect(module.declaredVars).toContain('a');
    expect(module.declaredVars).toContain('c');
    expect(module.declaredVars).toContain('e');
    expect(module.declaredVars).toContain('f');
    expect(module.declaredVars).toContain('restObj');
  });

  it('correctly compiles object rest destructuring with hyphenated keys without syntax error', () => {
    const src = `
      <script>
        const { 'content-type': contentType, ...restHeaders } = headers;
      </script>
      <div>{contentType}</div>
    `;
    const module = compile(src);
    expect(module.declaredVars).toContain('contentType');
    expect(module.declaredVars).toContain('restHeaders');
    const scriptConst = module.constants.find((c: any) => c && typeof c === 'object' && '__drift_fn__' in c);
    expect(scriptConst).toBeDefined();
    const fnStr = (scriptConst as any).__drift_fn__;
    expect(() => new Function('return ' + fnStr)()).not.toThrow();

    const scope: any = { headers: { 'content-type': 'application/json', authorization: 'Bearer token', host: 'localhost' } };
    const fn = new Function('return ' + fnStr)();
    fn(scope, ['contentType', 'restHeaders'], (s: any, k: string, v: any) => { s[k] = v; }, null, null, (s: any, k: string) => s[k]);
    expect(scope.contentType).toBe('application/json');
    expect(scope.restHeaders).toEqual({ authorization: 'Bearer token', host: 'localhost' });
  });

  it('BUG-027: unified destructuring assignments support nested objects, arrays, and defaults in expressions and statements', () => {
    const src = `
      <script>
        let x = state(0);
        let y = state(0);
        function update(source) {
          ({ a: x, b: { c: y = 42 } } = source);
        }
      </script>
      <button onclick={ () => update({ a: 1, b: {} }) }>Click</button>
    `;
    const module = compile(src);
    expect(module.declaredVars).toContain('x');
    expect(module.declaredVars).toContain('y');
    expect(module.declaredVars).toContain('update');
  });

  it('correctly compiles CatchClause with destructured parameters and defaults (BUG-009)', () => {
    const src = `
      <script>
        let result = state('');
        try {
          throw { message: 'failed', code: 500 };
        } catch ({ message = 'unknown', code = 0 }) {
          result = message + ':' + code;
        }
      </script>
      <div>{result}</div>
    `;
    const module = compile(src);
    const scriptConst = module.constants.find((c) => typeof c === 'object' && c !== null && '__drift_fn__' in c);
    expect(scriptConst).toBeDefined();
    const fnStr = (scriptConst as any).__drift_fn__;
    expect(fnStr).toContain('catch');
    expect(fnStr).toContain('message');
    expect(fnStr).toContain('code');
  });

  describe('derive() Computed State Compilation', () => {
    it('extracts derive(expr) bindings, dependencies, and creates constants', () => {
      const src = `
        <script>
          let count = state(0);
          let double = derive(count * 2);
          let quad = derive(double * 2);
        </script>
        <div>{double} - {quad}</div>
      `;
      const module = compile(src);
      expect(module.declaredVars).toContain('count');
      expect(module.declaredVars).toContain('double');
      expect(module.declaredVars).toContain('quad');

      expect(module.derived).toBeDefined();
      expect(module.derived?.length).toBe(2);

      const doubleBinding = module.derived?.find((d) => d.name === 'double');
      expect(doubleBinding).toBeDefined();
      expect(doubleBinding?.deps).toEqual(['count']);

      const quadBinding = module.derived?.find((d) => d.name === 'quad');
      expect(quadBinding).toBeDefined();
      expect(quadBinding?.deps).toEqual(['double']);
    });

    it('extracts derive(() => { ... }) function block bindings', () => {
      const src = `
        <script>
          let count = state(5);
          let status = derive(() => {
            if (count > 0) return 'Positive';
            return 'ZeroOrNegative';
          });
        </script>
        <div>{status}</div>
      `;
      const module = compile(src);
      const statusBinding = module.derived?.find((d) => d.name === 'status');
      expect(statusBinding).toBeDefined();
      expect(statusBinding?.deps).toEqual(['count']);
    });
  });

  describe('Custom Component Children Slot Compilation', () => {
    it('compiles component children into a sub-module in propsSpec.__drift_children__', () => {
      const src = `
        <script>
          import Card from './Card.drift';
          let count = state(10);
        </script>
        <Card title="Analytics">
          <p>Count is {count}</p>
        </Card>
      `;
      const module = compile(src);
      expect(Array.from(module.bytecode)).toContain(Opcode.MOUNT_COMPONENT);

      // Find propsSpec in constants
      const propsSpec = module.constants.find((c) => c && typeof c === 'object' && c.__drift_props__);
      expect(propsSpec).toBeDefined();
      expect(propsSpec.title).toBe('Analytics');
      expect(propsSpec.__drift_children__).toBeDefined();

      const childrenSubMod = module.constants[propsSpec.__drift_children__];
      expect(childrenSubMod).toBeDefined();
      expect(childrenSubMod.bytecode).toBeDefined();
      expect(childrenSubMod.reactiveBindings).toEqual([
        { name: 'count', type: 'variable', positions: [11] },
      ]);
    });
  });

  describe('effect() Reactive Side-Effects Compilation', () => {
    it('extracts effect(() => { ... }) bindings, dependencies, and creates constants', () => {
      const src = `
        <script>
          let count = state(0);
          let user = state("Alice");

          effect(() => {
            console.log(count, user);
          });
        </script>
        <div>{count}</div>
      `;
      const module = compile(src);
      expect(module.declaredVars).toContain('count');
      expect(module.declaredVars).toContain('user');

      expect(module.effects).toBeDefined();
      expect(module.effects?.length).toBe(1);

      const effect0 = module.effects![0]!;
      expect(effect0.deps).toContain('count');
      expect(effect0.deps).toContain('user');
      expect(effect0.exprIdx).toBeDefined();

      const fnConst = module.constants[effect0.exprIdx];
      expect(fnConst).toBeDefined();
      expect(fnConst.__drift_fn__).toContain('.log');
      expect(fnConst.__drift_fn__).toContain('"console"');
    });

    it('extracts effect(() => { ... }) with derived dependencies', () => {
      const src = `
        <script>
          let count = state(1);
          let double = derive(count * 2);

          effect(() => {
            console.log('Double changed:', double);
          });
        </script>
        <div>{double}</div>
      `;
      const module = compile(src);
      expect(module.effects).toBeDefined();
      expect(module.effects?.length).toBe(1);
      expect(module.effects![0]!.deps).toEqual(['double']);
    });

    it('handles mount-only effect with no state dependencies', () => {
      const src = `
        <script>
          effect(() => {
            console.log('Mounted component');
          });
        </script>
        <div>Static Content</div>
      `;
      const module = compile(src);
      expect(module.effects).toBeDefined();
      expect(module.effects?.length).toBe(1);
      expect(module.effects![0]!.deps).toEqual([]);
    });

    it('compiles async effect(async () => { ... }) correctly', () => {
      const src = `
        <script>
          let userId = state(42);
          let data = state(null);

          effect(async () => {
            const res = await fetch('/api/' + userId);
            data = await res.json();
          });
        </script>
        <div>{userId}</div>
      `;
      const module = compile(src);
      expect(module.effects).toBeDefined();
      expect(module.effects?.length).toBe(1);
      expect(module.effects![0]!.deps).toEqual(['userId']);

      const fnConst = module.constants[module.effects![0]!.exprIdx];
      expect(fnConst.__drift_fn__).toContain('async');
      expect(fnConst.__drift_fn__).toContain('await');
    });

    it('filters effect statements from EXEC_SCRIPT constants', () => {
      const src = `
        <script>
          let title = state("Hello");
          effect(() => {
            console.log(title);
          });
        </script>
        <h1>{title}</h1>
      `;
      const module = compile(src);
      const execScriptIdx = Array.from(module.bytecode).indexOf(Opcode.EXEC_SCRIPT);
      expect(execScriptIdx).not.toBe(-1);
      const scriptBodyConstIdx = module.bytecode[execScriptIdx + 1]!;
      const scriptConst = module.constants[scriptBodyConstIdx];
      expect(scriptConst).toBeDefined();
      expect(scriptConst.__drift_fn__).toContain('"title"');
      expect(scriptConst.__drift_fn__).not.toContain('.log');
    });

    it('emits clean CallExpression without synthetic array mutator IIFEs', () => {
      const src = `
        <script>
          let list = state([]);
          function addItem(x) {
            list.push(x);
          }
        </script>
        <button onclick={() => list.push(1)}>Add</button>
      `;
      const module = compile(src);
      const allFnStrings = module.constants
        .filter((c: any) => c && typeof c === 'object' && typeof c.__drift_fn__ === 'string')
        .map((c: any) => c.__drift_fn__);

      expect(allFnStrings.length).toBeGreaterThan(0);
      for (const fn of allFnStrings) {
        expect(fn).not.toContain('(() => { const _res =');
        expect(fn).not.toContain('setScopeValue(scope, "list", scope["list"])');
      }
    });

    it('BUG-118: emits simplified getScopeValue without 4-tier ternary fallback for identifiers', () => {
      const src = `<div>{count + offset}</div>`;
      const module = compile(src);
      const exprConst = module.constants.find((c: any) => c && typeof c === 'object' && typeof c.__drift_fn__ === 'string');
      expect(exprConst).toBeDefined();
      const fnStr = exprConst.__drift_fn__;

      expect(fnStr).toContain('getScopeValue(scope, "count")');
      expect(fnStr).toContain('getScopeValue(scope, "offset")');
      expect(fnStr).not.toContain('typeof getScopeValue');
      expect(fnStr).not.toContain('inScopeChain(scope,');
      expect(fnStr).not.toContain('typeof globalThis');
    });

    it('BUG-118: astToJS generates direct getScopeValue or local variable references', () => {
      expect(astToJS({ type: 'Identifier', name: 'count' })).toBe('getScopeValue(scope, "count")');
      expect(astToJS({ type: 'Identifier', name: 'undefined' })).toBe('undefined');
      expect(astToJS({ type: 'Identifier', name: 'item' }, new Set(['item']))).toBe('item');
    });

    it('BUG-117: records loop alias variables in body sub-module reactiveBindings and expression deps', () => {
      const src = `
        <script>
          let list = state([]);
          let prefix = state("Item: ");
        </script>
        @for (item, index) in list {
          <li class="{item.active}">{prefix} {item.name} #{index}</li>
        }
      `;
      const module = compile(src);
      const reactiveForIdx = module.bytecode.indexOf(Opcode.REACTIVE_FOR);
      expect(reactiveForIdx).toBeGreaterThan(-1);

      const bodyIdx = module.bytecode[reactiveForIdx + 6]!;
      const bodyMod = module.constants[bodyIdx];
      expect(bodyMod).toBeDefined();

      const itemBinding = bodyMod.reactiveBindings.find((b: any) => b.name === 'item');
      const indexBinding = bodyMod.reactiveBindings.find((b: any) => b.name === 'index');
      const prefixBinding = bodyMod.reactiveBindings.find((b: any) => b.name === 'prefix');

      expect(itemBinding).toBeDefined();
      expect(itemBinding.positions.length).toBeGreaterThan(0);
      expect(indexBinding).toBeDefined();
      expect(indexBinding.positions.length).toBeGreaterThan(0);
      expect(prefixBinding).toBeDefined();

      // Outer rowDeps should only contain outer variable 'prefix', not loop-local 'item' or 'index'
      const rowDepsIdx = module.bytecode[reactiveForIdx + 9]!;
      const rowDeps = module.constants[rowDepsIdx];
      expect(rowDeps).toContain('prefix');
      expect(rowDeps).not.toContain('item');
      expect(rowDeps).not.toContain('index');
    });

    it('BUG-117: records destructured pattern identifiers in body sub-module reactiveBindings', () => {
      const src = `
        <script>
          let users = state([]);
        </script>
        @for (({ id, name }, i) in users) {
          <div data-id={id}>{name} - {i}</div>
        }
      `;
      const module = compile(src);
      const reactiveForIdx = module.bytecode.indexOf(Opcode.REACTIVE_FOR);
      const bodyIdx = module.bytecode[reactiveForIdx + 6]!;
      const bodyMod = module.constants[bodyIdx];

      const idBinding = bodyMod.reactiveBindings.find((b: any) => b.name === 'id');
      const nameBinding = bodyMod.reactiveBindings.find((b: any) => b.name === 'name');
      const iBinding = bodyMod.reactiveBindings.find((b: any) => b.name === 'i');

      expect(idBinding).toBeDefined();
      expect(idBinding.positions.length).toBeGreaterThan(0);
      expect(nameBinding).toBeDefined();
      expect(nameBinding.positions.length).toBeGreaterThan(0);
      expect(iBinding).toBeDefined();
      expect(iBinding.positions.length).toBeGreaterThan(0);
    });

    it('compiles templates containing XML namespaced attributes and emails without error', () => {
      const src = `
        <svg xmlns:xlink="http://www.w3.org/1999/xlink">
          <use xlink:href="#icon-id" xml:space="preserve" />
        </svg>
        <p>Support: help@driftjs.com, Ping: @driftjs</p>
      `;
      const module = compile(src);
      expect(module.constants).toContain('xlink:href');
      expect(module.constants).toContain('#icon-id');
      expect(module.constants).toContain('xml:space');
      expect(module.constants).toContain('Support: help@driftjs.com, Ping: @driftjs');
    });

    it('BUG-2: compileAsyncNode excludes async alias and catch error variable from outer reactive deps', () => {
      const src = `
        <script>
          let user = state(null);
          let err = state(null);
        </script>
        @async fetchUser() as user {
          <div>{user.name}</div>
        }
        @catch err {
          <div>{err.message}</div>
        }
      `;
      const module = compile(src);
      const reactiveAsyncIdx = Array.from(module.bytecode).indexOf(Opcode.REACTIVE_ASYNC);
      expect(reactiveAsyncIdx).not.toBe(-1);

      // REACTIVE_ASYNC parentReg promiseIdx aliasIdx bodyIdx fallbackIdx catchIdx depsIdx aliasPopulatorIdx
      const depsIdx = module.bytecode[reactiveAsyncIdx + 7]!;
      const deps = module.constants[depsIdx] as string[];
      expect(deps).toBeDefined();
      expect(deps).not.toContain('user');
      expect(deps).not.toContain('err');
    });

    it('BUG-3: astToJS generates short-circuiting logical assignments for ||=, &&=, and ??=', () => {
      const src = `
        <script>
          let a = state('initial');
          let b = state('');
          let c = state(null);
          let called = state(false);
          function sideEffect() {
            called = true;
            return 'side-effect';
          }
          function run() {
            a ||= sideEffect();
            b &&= sideEffect();
            c ??= 'fallback';
          }
        </script>
        <button onclick={run}>Run</button>
      `;
      const module = compile(src);
      const scriptConst = module.constants.find((c: any) => c && typeof c === 'object' && '__drift_fn__' in c);
      expect(scriptConst).toBeDefined();
      const fnStr = (scriptConst as any).__drift_fn__;

      expect(fnStr).toContain('scope["a"]')
      expect(fnStr).toContain('||');
      expect(fnStr).toContain('&&');
      expect(fnStr).toContain('??');

      // Test execution: evaluating with a truthy 'a' should NOT invoke sideEffect
      const scope: any = {
        state,
        a: 'truthy',
        b: '',
        c: null,
        called: false,
        sideEffect: () => { scope.called = true; return 'from-effect'; },
      };
      const fn = new Function('return ' + fnStr)();
      fn(scope, ['a', 'b', 'c', 'called', 'sideEffect', 'run'], setScopeValue, inScopeChain, resolveIterable, getScopeValue, setScopeProp);

      // Call run()
      scope.run();

      // a ||= sideEffect() must NOT call sideEffect() because a is already truthy
      expect(scope.called).toBe(false);
      expect(scope.a).toBe('initial');
      // c ??= 'fallback' should set fallback because c was null
      expect(scope.c).toBe('fallback');
    });
  });

  describe('BUG-03: Constant pool O(1) deduplication & submodule isolation', () => {
    it('deduplicates identical primitive and compound constants into single pool entries', () => {
      const src = `
        <div>
          <span>Hello</span>
          <span>Hello</span>
          <button class="btn" data-active="true">Click</button>
          <a class="btn" data-active="true">Link</a>
        </div>
      `;
      const mod = compile(src);
      const spanCount = mod.constants.filter((c) => c === 'span').length;
      expect(spanCount).toBe(1);

      const helloCount = mod.constants.filter((c) => c === 'Hello').length;
      expect(helloCount).toBe(1);

      const btnCount = mod.constants.filter((c) => c === 'btn').length;
      expect(btnCount).toBe(1);
    });

    it('isolates sub-module constant pools and preserves parent constant indices without collision', () => {
      const src = `
        <div>
          <span>Parent Text</span>
          @if show {
            <p>Parent Text</p>
          }
          <span>Parent Text</span>
        </div>
      `;
      const mod = compile(src);
      // 'Parent Text' in the main module constant pool should only appear once
      const parentOccurrences = mod.constants.filter((c) => c === 'Parent Text').length;
      expect(parentOccurrences).toBe(1);

      // Sub-module in @if branch has its own constant pool
      const ifSubMod = mod.constants.find((c) => c && typeof c === 'object' && 'bytecode' in c);
      expect(ifSubMod).toBeDefined();
      expect(ifSubMod.constants).toContain('Parent Text');
      expect(ifSubMod.constants).toContain('p');
    });
  });

  describe('BUG-04: Single-pass analyzeExpression and WeakMap caching', () => {
    it('extracts identifiers, dependencies, and rootIdentifier in a single pass', () => {
      const ast = {
        type: 'BinaryExpression',
        operator: '+',
        left: { type: 'Identifier', name: 'count' },
        right: {
          type: 'MemberExpression',
          object: { type: 'Identifier', name: 'user' },
          property: { type: 'Identifier', name: 'age' },
          computed: false,
        },
      };

      const declaredVars = new Set(['count', 'user', 'other']);
      const analysis = analyzeExpression(ast, declaredVars);

      expect(analysis.code).toBe('(getScopeValue(scope, "count") + (getScopeValue(scope, "user").age))');
      expect(analysis.identifiers).toEqual(new Set(['count', 'user']));
      expect(analysis.deps).toEqual(['count', 'user']);
      expect(analysis.rootIdentifier).toBe(null); // BinaryExpression root
    });

    it('caches analysis in DriftGenerator to prevent repeated AST walks for reactive bindings', () => {
      const sfc = `
        <script>
          let count = state(0);
          let title = state('Test');
        </script>
        <div class={title} data-count={count}>
          {count}
        </div>
      `;
      const mod = compile(sfc);
      expect(mod.reactiveBindings).toBeDefined();
      const countBinding = mod.reactiveBindings!.find((b) => b.name === 'count');
      expect(countBinding).toBeDefined();
      expect(countBinding!.positions.length).toBe(2); // attribute + text interpolation
    });
  });

  describe('ReactiveBinding Classification (variable, property, derived)', () => {
    it('classifies direct state variables as type: "variable"', () => {
      const sfc = `
        <script>
          let count = state(0);
        </script>
        <div>{count}</div>
      `;
      const mod = compile(sfc);
      expect(mod.reactiveBindings).toBeDefined();
      const binding = mod.reactiveBindings!.find((b) => b.name === 'count');
      expect(binding).toBeDefined();
      expect(binding!.type).toBe('variable');
      expect(binding!.name).toBe('count');
      expect(binding!.positions.length).toBeGreaterThan(0);
    });

    it('classifies member access as type: "property"', () => {
      const sfc = `
        <script>
          let user = state({ name: 'Alice' });
        </script>
        <div>{user.name}</div>
      `;
      const mod = compile(sfc);
      expect(mod.reactiveBindings).toBeDefined();
      const binding = mod.reactiveBindings!.find((b) => b.name === 'user');
      expect(binding).toBeDefined();
      expect(binding!.type).toBe('property');
      expect(binding!.name).toBe('user');
      expect(binding!.positions.length).toBeGreaterThan(0);
    });

    it('classifies optional chaining member access as type: "property"', () => {
      const sfc = `
        <script>
          let user = state({ profile: { name: 'Alice' } });
        </script>
        <div>{user?.profile?.name}</div>
      `;
      const mod = compile(sfc);
      expect(mod.reactiveBindings).toBeDefined();
      const binding = mod.reactiveBindings!.find((b) => b.name === 'user');
      expect(binding).toBeDefined();
      expect(binding!.type).toBe('property');
    });

    it('classifies derive() computed state as type: "derived"', () => {
      const sfc = `
        <script>
          let count = state(0);
          let double = derive(count * 2);
        </script>
        <div>{double}</div>
      `;
      const mod = compile(sfc);
      expect(mod.reactiveBindings).toBeDefined();
      const countBinding = mod.reactiveBindings!.find((b) => b.name === 'count');
      const doubleBinding = mod.reactiveBindings!.find((b) => b.name === 'double');

      expect(countBinding).toBeUndefined(); // count is in derive(), not in template directly
      expect(doubleBinding).toBeDefined();
      expect(doubleBinding!.type).toBe('derived');
      expect(doubleBinding!.name).toBe('double');
    });

    it('segregates positions when a variable is used both as a property and as a variable', () => {
      const sfc = `
        <script>
          let user = state({ name: 'Alice' });
        </script>
        <div>
          <span>{user.name}</span>
          <span>{user}</span>
        </div>
      `;
      const mod = compile(sfc);
      expect(mod.reactiveBindings).toBeDefined();
      const propBinding = mod.reactiveBindings!.find((b) => b.name === 'user' && b.type === 'property');
      const varBinding = mod.reactiveBindings!.find((b) => b.name === 'user' && b.type === 'variable');

      expect(propBinding).toBeDefined();
      expect(varBinding).toBeDefined();
      expect(propBinding!.positions).not.toEqual(varBinding!.positions);
    });

    it('isPropertyAccess correctly detects object property accesses vs bare reads', () => {
      expect(isPropertyAccess(null, 'user')).toBe(false);

      const propAST = {
        type: 'MemberExpression',
        object: { type: 'Identifier', name: 'user' },
        property: { type: 'Identifier', name: 'name' },
      };
      expect(isPropertyAccess(propAST, 'user')).toBe(true);
      expect(isPropertyAccess(propAST, 'name')).toBe(false);

      const binaryAST = {
        type: 'BinaryExpression',
        left: { type: 'Identifier', name: 'count' },
        operator: '+',
        right: { type: 'Literal', value: 1 },
      };
      expect(isPropertyAccess(binaryAST, 'count')).toBe(false);
    });
  });
});



