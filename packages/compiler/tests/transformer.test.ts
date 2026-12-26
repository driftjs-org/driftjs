import { describe, it, expect } from 'vitest';
import { DriftLexer } from '../src/lexer.js';
import { DriftParser } from '../src/parser.js';
import { DriftTransformer, traverseTemplateAST } from '../src/transformer.js';
import { compile } from '../src/index.js';
import { ASTNodeType, type ElementNode, type TextNode, type InterpolationNode } from '../types/index.js';

describe('DriftTransformer', () => {
  it('should strip redundant whitespace and newline text nodes between elements', () => {
    const input = `
      <div>
        <span>Hello</span>
      </div>
    `;
    const lexer = new DriftLexer(input);
    const parser = new DriftParser(lexer);
    const rawAst = parser.parse();

    const transformer = new DriftTransformer(rawAst);
    const transformedAst = transformer.transform();

    // Top-level body should contain only 1 ElementNode (div), whitespace TextNodes removed
    expect(transformedAst.body.length).toBe(1);
    const div = transformedAst.body[0] as ElementNode;
    expect(div.tagName).toBe('div');

    // div.children should contain only 1 ElementNode (span), whitespace TextNodes removed
    expect(div.children.length).toBe(1);
    const span = div.children[0] as ElementNode;
    expect(span.tagName).toBe('span');
    expect((span.children[0] as TextNode).content).toBe('Hello');
  });

  it('should transform raw interpolation strings into Acorn JS AST nodes', () => {
    const input = '<h1>{ user.name }</h1>';
    const lexer = new DriftLexer(input);
    const parser = new DriftParser(lexer);
    const rawAst = parser.parse();

    const transformer = new DriftTransformer(rawAst);
    const transformedAst = transformer.transform();

    const h1 = transformedAst.body[0] as ElementNode;
    const interp = h1.children[0] as InterpolationNode;
    expect(interp.type).toBe(ASTNodeType.Interpolation);

    const expr = interp.expression as any;
    expect(expr.type).toBe('MemberExpression');
    expect(expr.object.name).toBe('user');
    expect(expr.property.name).toBe('name');
  });

  it('should transform script tag text child into stripped Acorn JS statement AST', () => {
    const input = '<script>let count = 0;</script>';
    const lexer = new DriftLexer(input);
    const parser = new DriftParser(lexer);
    const rawAst = parser.parse();

    const transformer = new DriftTransformer(rawAst);
    const transformedAst = transformer.transform();

    const script = transformedAst.body[0] as ElementNode;
    expect(script.tagName).toBe('script');

    const scriptTextNode = script.children[0] as TextNode;
    const jsContent = scriptTextNode.content as any;
    expect(jsContent.type).toBe('VariableDeclaration');
    expect(jsContent.kind).toBe('let');
    expect(jsContent.declarations[0].id.name).toBe('count');
  });

  it('should enrich nested directive expressions (If, For, Switch) into Acorn JS AST nodes', () => {
    const input = `
      @switch user.getRole() {
        @case "admin" {
          @for item in store.getItems(10) {
            @if item.price > 100 {
              <span>{ item.name }</span>
            }
          }
        }
      }
    `;
    const lexer = new DriftLexer(input);
    const parser = new DriftParser(lexer);
    const rawAst = parser.parse();

    const transformer = new DriftTransformer(rawAst);
    const transformedAst = transformer.transform();

    const switchNode = transformedAst.body[0] as any;
    expect(switchNode.type).toBe(ASTNodeType.Switch);
    expect(switchNode.discriminant.type).toBe('CallExpression');
    expect(switchNode.cases[0].expression.type).toBe('Literal');

    const forNode = switchNode.cases[0].body.find((n: any) => n.type === ASTNodeType.For);
    expect(forNode.iterable.type).toBe('CallExpression');

    const ifNode = forNode.body.find((n: any) => n.type === ASTNodeType.If);
    expect(ifNode.test.type).toBe('BinaryExpression');
  });

  it('should throw DriftParserError when an invalid JS syntax expression is encountered in an interpolation', () => {
    const input = '<div>{ 1 + * 2 }</div>';
    const lexer = new DriftLexer(input);
    const parser = new DriftParser(lexer);
    const rawAst = parser.parse();

    const transformer = new DriftTransformer(rawAst);
    expect(() => transformer.transform()).toThrow();
  });

  it('preserves all sibling elements in @default case of @switch', () => {
    const input = `
      @switch role {
        @default {
          <p>Line 1</p>
          <p>Line 2</p>
          <p>Line 3</p>
        }
      }
    `;
    const lexer = new DriftLexer(input);
    const parser = new DriftParser(lexer);
    const rawAst = parser.parse();

    const transformer = new DriftTransformer(rawAst);
    const transformedAst = transformer.transform();

    const switchNode = transformedAst.body[0] as any;
    expect(switchNode.type).toBe(ASTNodeType.Switch);
    expect(switchNode.cases).toHaveLength(1);
    expect(switchNode.cases[0].expression).toBeNull();
    expect(switchNode.cases[0].body).toHaveLength(3);
    expect(switchNode.cases[0].body[0].tagName).toBe('p');
    expect(switchNode.cases[0].body[1].tagName).toBe('p');
    expect(switchNode.cases[0].body[2].tagName).toBe('p');
  });

  describe('BUG-023: traverseTemplateAST visitor pattern', () => {
    it('traverses and mutates Template AST nodes using custom visitor hooks', () => {
      const input = '<div><p>Paragraph 1</p><p>Paragraph 2</p></div>';
      const lexer = new DriftLexer(input);
      const parser = new DriftParser(lexer);
      const rawAst = parser.parse();

      const visitedTags: string[] = [];
      const transformed = traverseTemplateAST(rawAst, {
        Element: (node) => {
          visitedTags.push(node.tagName);
          if (node.tagName === 'p') {
            return {
              ...node,
              tagName: 'span',
            };
          }
        },
      });

      expect(visitedTags).toContain('div');
      expect(visitedTags).toContain('p');

      const div = transformed.body[0] as ElementNode;
      expect(div.tagName).toBe('div');
      const children = div.children.filter((c) => c.type === ASTNodeType.Element) as ElementNode[];
      expect(children).toHaveLength(2);
      expect(children[0]?.tagName).toBe('span');
      expect(children[1]?.tagName).toBe('span');
    });
  });

  describe('Milestone 2: Fine-Grained Reactive Symbol Segregation & Desugaring', () => {
    it('segregates state(), derived(), and plain let variables into their respective symbol tables', () => {
      const input = `
        <script>
          let count = state(0);
          let double = derived(() => count * 2);
          let temp = 0;
          const MAX = 100;
          function helper() {}
        </script>
        <div>{count} {double} {temp}</div>
      `;
      const lexer = new DriftLexer(input);
      const parser = new DriftParser(lexer);
      const rawAst = parser.parse();
      const transformer = new DriftTransformer(rawAst);
      const transformedAst = transformer.transform();

      expect(transformer.reactiveSymbolTable.has('count')).toBe(true);
      expect(transformer.derivedSymbolTable.has('double')).toBe(true);
      expect(transformer.staticSymbolTable.has('temp')).toBe(true);
      expect(transformer.staticSymbolTable.has('MAX')).toBe(true);
      expect(transformer.staticSymbolTable.has('helper')).toBe(true);

      const mod = compile(input);
      const countBinding = mod.reactiveBindings?.find((b) => b.name === 'count');
      const doubleBinding = mod.reactiveBindings?.find((b) => b.name === 'double');
      const tempBinding = mod.reactiveBindings?.find((b) => b.name === 'temp');

      expect(countBinding).toBeDefined();
      expect(countBinding?.type).toBe('variable');
      expect(doubleBinding).toBeDefined();
      expect(doubleBinding?.type).toBe('derived');
      expect(tempBinding).toBeUndefined(); // Plain let in presence of explicit state() does not generate ReactiveBinding
    });

    it('auto-desugars count++ and member assignments to invoke __drift_mark_dirty__', () => {
      const input = `
        <script>
          let count = state(0);
          let user = state({ name: 'Alice', age: 30 });
          let temp = 0;

          function inc() {
            count++;
            user.age = 31;
            temp++;
          }
        </script>
        <div>{count}</div>
      `;
      const lexer = new DriftLexer(input);
      const parser = new DriftParser(lexer);
      const rawAst = parser.parse();
      const transformer = new DriftTransformer(rawAst);
      const transformedAst = transformer.transform();

      const script = transformedAst.body.find((n: any) => (n as any).tagName === 'script') as ElementNode;
      const scriptText = script.children[0] as TextNode;
      const scriptAst = scriptText.content as any[];

      const fnDecl = scriptAst.find((s: any) => s.type === 'FunctionDeclaration' && s.id.name === 'inc');
      expect(fnDecl).toBeDefined();

      const fnStatements = fnDecl.body.body;
      const dirtyCalls = fnStatements
        .filter((s: any) => s.type === 'ExpressionStatement' && s.expression?.type === 'CallExpression' && s.expression.callee?.name === '__drift_mark_dirty__')
        .map((s: any) => s.expression.arguments[0]?.value);

      expect(dirtyCalls).toContain('count');
      expect(dirtyCalls).toContain('user');
      expect(dirtyCalls).not.toContain('temp');
    });

    it('never registers plain let/var declarations as reactive state', () => {
      const input = `
        <script>
          let count = 0;
          var total = 1;
          const MAX = 10;

          function inc() {
            count++;
            total += 2;
          }
        </script>
        <div>{count} {total}</div>
      `;
      const lexer = new DriftLexer(input);
      const parser = new DriftParser(lexer);
      const rawAst = parser.parse();
      const transformer = new DriftTransformer(rawAst);
      const transformedAst = transformer.transform();

      expect(transformer.reactiveSymbolTable.size).toBe(0);
      expect(transformer.derivedSymbolTable.size).toBe(0);
      expect(transformer.staticSymbolTable.has('count')).toBe(true);
      expect(transformer.staticSymbolTable.has('total')).toBe(true);

      const script = transformedAst.body.find((n: any) => (n as any).tagName === 'script') as ElementNode;
      const scriptAst = (script.children[0] as TextNode).content as any[];
      const fnDecl = scriptAst.find((s: any) => s.type === 'FunctionDeclaration' && s.id.name === 'inc');
      const dirtyCalls = fnDecl.body.body
        .filter((s: any) => s.type === 'ExpressionStatement' && s.expression?.callee?.name === '__drift_mark_dirty__');
      expect(dirtyCalls).toHaveLength(0);

      const mod = compile(input);
      expect(mod.reactiveBindings ?? []).toHaveLength(0);
    });
  });
});
