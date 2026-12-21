import { describe, expect, it } from 'vitest';
import {
  SeededRandom,
  generateDictionary,
  generateFeed,
  generateProductCatalogue,
  generateTree,
} from '../src/generator.js';

describe('SeededRandom (PRNG)', () => {
  it('produces identical output for identical seeds', () => {
    const rng1 = new SeededRandom(12345);
    const rng2 = new SeededRandom(12345);

    const seq1 = Array.from({ length: 10 }, () => rng1.next());
    const seq2 = Array.from({ length: 10 }, () => rng2.next());

    expect(seq1).toEqual(seq2);
  });

  it('produces divergent output for different seeds', () => {
    const rng1 = new SeededRandom(12345);
    const rng2 = new SeededRandom(54321);

    expect(rng1.next()).not.toEqual(rng2.next());
  });

  it('generates integers within bounds [min, max]', () => {
    const rng = new SeededRandom(999);
    for (let i = 0; i < 100; i++) {
      const val = rng.nextInt(5, 12);
      expect(val).toBeGreaterThanOrEqual(5);
      expect(val).toBeLessThanOrEqual(12);
      expect(Number.isInteger(val)).toBe(true);
    }
  });

  it('swaps min and max gracefully if inverted', () => {
    const rng = new SeededRandom(888);
    const val = rng.nextInt(20, 10);
    expect(val).toBeGreaterThanOrEqual(10);
    expect(val).toBeLessThanOrEqual(20);
  });

  it('picks random elements from collections and throws on empty', () => {
    const rng = new SeededRandom(777);
    const items = ['a', 'b', 'c'];
    expect(items).toContain(rng.pick(items));
    expect(() => rng.pick([])).toThrow('Cannot pick from an empty collection');
  });

  it('shuffles arrays non-destructively', () => {
    const rng = new SeededRandom(666);
    const original = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const shuffled = rng.shuffle(original);

    expect(shuffled).toHaveLength(original.length);
    expect(shuffled.slice().sort((a, b) => a - b)).toEqual(original);
    // Should return a new copy
    expect(shuffled).not.toBe(original);
  });
});

describe('Data Generators', () => {
  it('generates a deterministic tree structure', () => {
    const tree1 = generateTree(3, 3, 42);
    const tree2 = generateTree(3, 3, 42);

    expect(tree1).toEqual(tree2);
    expect(tree1.type).toBe('folder');
    expect(tree1.children).toBeDefined();
    expect(tree1.children!.length).toBeGreaterThan(0);
  });

  it('generates deterministic polymorphic feed items', () => {
    const feed1 = generateFeed(20, 101);
    const feed2 = generateFeed(20, 101);

    expect(feed1).toEqual(feed2);
    expect(feed1).toHaveLength(20);

    const types = new Set(feed1.map((item) => item.type));
    expect(types.size).toBeGreaterThan(1); // Heterogeneous types present

    for (const item of feed1) {
      expect(item.id).toMatch(/^feed-\d+$/);
      expect(item.title).toBeTruthy();
      expect(item.payload).toBeTypeOf('object');
    }
  });

  it('generates product catalogue items for SSR tests', () => {
    const catalogue = generateProductCatalogue(50, 202);
    expect(catalogue).toHaveLength(50);

    for (const prod of catalogue) {
      expect(prod.id).toMatch(/^prod-\d+$/);
      expect(prod.sku).toMatch(/^SKU-\d+$/);
      expect(prod.price).toBeGreaterThan(0);
      expect(prod.rating).toBeGreaterThanOrEqual(1);
      expect(prod.rating).toBeLessThanOrEqual(5);
    }
  });

  it('generates dictionary words for search input filtering', () => {
    const dict = generateDictionary(100, 303);
    expect(dict).toHaveLength(100);

    for (const entry of dict) {
      expect(entry.word.length).toBeGreaterThan(0);
      expect(entry.definition.length).toBeGreaterThan(0);
      expect(entry.score).toBeGreaterThanOrEqual(1);
    }
  });
});
