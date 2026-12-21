/**
 * @file generator.ts
 * Deterministic pseudo-random fixtures and data structures for benchmark scenarios.
 */

import type { FeedContentType, FeedItem, ProductItem, TreeNode } from './types.js';

/**
 * High-performance deterministic Mulberry32 PRNG.
 */
export class SeededRandom {
  private state: number;

  constructor(seed = 0x1337cafe) {
    this.state = (seed === 0 ? 0x1337cafe : seed) >>> 0;
  }

  /**
   * Returns a float in [0, 1).
   */
  next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /**
   * Returns an integer in [min, max] inclusive.
   */
  nextInt(min: number, max: number): number {
    if (min > max) {
      const temp = min;
      min = max;
      max = temp;
    }
    return Math.floor(this.next() * (max - min + 1)) + min;
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) {
      throw new Error('Cannot pick from an empty collection');
    }
    const idx = this.nextInt(0, items.length - 1);
    return items[idx]!;
  }

  shuffle<T>(items: readonly T[]): T[] {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = this.nextInt(0, i);
      const temp = copy[i]!;
      copy[i] = copy[j]!;
      copy[j] = temp;
    }
    return copy;
  }
}

const WORDS = [
  'alpha', 'quantum', 'drift', 'signal', 'reactive', 'compiler', 'bytecode', 'register',
  'virtual', 'machine', 'reconciler', 'stream', 'hydrate', 'suspense', 'dynamic', 'context',
  'fragment', 'template', 'pipeline', 'engine', 'fiber', 'scheduler', 'kernel', 'dispatch'
] as const;

const CATEGORIES = [
  'Electronics', 'Home & Kitchen', 'Books', 'Software', 'Wearables', 'Industrial', 'Audio'
] as const;

const AUTHORS = [
  'Ada Lovelace', 'Alan Turing', 'Grace Hopper', 'Claude Shannon', 'John von Neumann'
] as const;

/**
 * Generates a deterministic nested file-tree structure.
 */
export function generateTree(
  maxDepth = 4,
  breadth = 4,
  seed = 42
): TreeNode {
  const rng = new SeededRandom(seed);
  let idCounter = 0;

  function buildBranch(currentDepth: number, parentPath: string): TreeNode {
    const id = `node-${++idCounter}`;
    const isFolder = currentDepth < maxDepth && (currentDepth === 0 || rng.next() > 0.3);

    if (isFolder) {
      const folderName = `${rng.pick(WORDS)}-${idCounter}`;
      const path = `${parentPath}/${folderName}`;
      const childrenCount = rng.nextInt(1, breadth);
      const children: TreeNode[] = [];

      for (let i = 0; i < childrenCount; i++) {
        children.push(buildBranch(currentDepth + 1, path));
      }

      return {
        id,
        name: folderName,
        type: 'folder',
        isExpanded: currentDepth < 2,
        children,
      };
    }

    const fileName = `${rng.pick(WORDS)}.${rng.pick(['ts', 'drift', 'json', 'css', 'md'])}`;
    return {
      id,
      name: fileName,
      type: 'file',
      size: rng.nextInt(64, 65536),
    };
  }

  return buildBranch(0, 'root');
}

/**
 * Generates deterministic heterogeneous polymorphic feed items.
 */
export function generateFeed(count = 100, seed = 101): readonly FeedItem[] {
  const rng = new SeededRandom(seed);
  const contentTypes: readonly FeedContentType[] = ['article', 'video', 'poll', 'gallery'];
  const items: FeedItem[] = [];

  for (let i = 0; i < count; i++) {
    const id = `feed-${i + 1}`;
    const type = rng.pick(contentTypes);
    const title = `${rng.pick(WORDS)} ${rng.pick(WORDS)} ${i + 1}`;
    const author = rng.pick(AUTHORS);
    const timestamp = 1700000000000 + i * 3600000;
    const tagCount = rng.nextInt(1, 3);
    const tags: string[] = [];
    for (let t = 0; t < tagCount; t++) {
      tags.push(rng.pick(WORDS));
    }

    let payload: Record<string, unknown> = {};
    if (type === 'article') {
      payload = {
        wordCount: rng.nextInt(300, 2500),
        excerpt: `A deep dive into ${rng.pick(WORDS)} architecture and system design.`,
      };
    } else if (type === 'video') {
      payload = {
        durationSec: rng.nextInt(30, 3600),
        resolution: rng.pick(['1080p', '4K', '720p']),
      };
    } else if (type === 'poll') {
      payload = {
        question: `Which ${rng.pick(WORDS)} design is best?`,
        options: ['Option A', 'Option B', 'Option C'],
        votes: [rng.nextInt(10, 500), rng.nextInt(10, 500), rng.nextInt(10, 500)],
      };
    } else {
      payload = {
        imagesCount: rng.nextInt(2, 8),
        layout: rng.pick(['grid', 'carousel', 'masonry']),
      };
    }

    items.push({
      id,
      type,
      title,
      author,
      timestamp,
      tags,
      metrics: {
        likes: rng.nextInt(0, 10000),
        comments: rng.nextInt(0, 500),
        views: rng.nextInt(50, 50000),
      },
      payload,
    });
  }

  return items;
}

/**
 * Generates deterministic product catalogue items for SSR and Hydration tests.
 */
export function generateProductCatalogue(count = 200, seed = 202): readonly ProductItem[] {
  const rng = new SeededRandom(seed);
  const items: ProductItem[] = [];

  for (let i = 0; i < count; i++) {
    const id = `prod-${i + 1}`;
    const sku = `SKU-${rng.nextInt(10000, 99999)}`;
    const category = rng.pick(CATEGORIES);
    const name = `${category} ${rng.pick(WORDS)} ${rng.pick(WORDS)} Pro`;
    const price = Math.round((rng.nextInt(15, 1200) + rng.next()) * 100) / 100;
    const rating = Math.round((3 + rng.next() * 2) * 10) / 10;
    const inStock = rng.next() > 0.15;
    const tagCount = rng.nextInt(1, 4);
    const tags: string[] = [];
    for (let t = 0; t < tagCount; t++) {
      tags.push(rng.pick(WORDS));
    }
    const description = `Engineered for superior ${rng.pick(WORDS)} with full support for modern ${rng.pick(WORDS)}.`;

    items.push({
      id,
      sku,
      name,
      category,
      price,
      rating,
      inStock,
      tags,
      description,
    });
  }

  return items;
}

/**
 * Generates a searchable word dictionary for live input filtering (INP).
 */
export function generateDictionary(count = 5000, seed = 303): readonly { readonly word: string; readonly definition: string; readonly score: number }[] {
  const rng = new SeededRandom(seed);
  const items: { word: string; definition: string; score: number }[] = [];

  for (let i = 0; i < count; i++) {
    const w1 = rng.pick(WORDS);
    const w2 = rng.pick(WORDS);
    const word = `${w1}${w2}${i}`;
    const definition = `Specification and documentation for ${w1} utilizing ${w2} principles.`;
    const score = rng.nextInt(1, 1000);
    items.push({ word, definition, score });
  }

  return items;
}
