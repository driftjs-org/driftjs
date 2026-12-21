/**
 * @file ssr-entry.ts
 * SolidJS headless SSR and streaming renderer using solid-js/web server runtime.
 */

import { createRequire } from 'node:module';
import { generateProductCatalogue, type ProductItem } from 'driftjs-benchmark-core';

const require = createRequire(import.meta.url);
const solidServer = require('solid-js/web/dist/server.cjs') as {
  renderToString: (fn: () => unknown) => string;
  renderToStream: (fn: () => unknown) => { pipeTo: (dest: WritableStream<Uint8Array>) => void };
  ssr: (strings: string[], ...values: unknown[]) => unknown;
  escape: (s: string) => string;
};

function resolveItems(payload?: unknown): readonly ProductItem[] {
  if (Array.isArray(payload)) return payload as ProductItem[];
  const count =
    payload && typeof payload === 'object' && typeof (payload as { count?: unknown }).count === 'number'
      ? (payload as { count: number }).count
      : 50;
  return generateProductCatalogue(count, 42);
}

const CARD_TMPL = [
  '<div class="product-card" data-sku="',
  '"><h3>',
  '</h3><span class="price">$',
  '</span><span class="rating">',
  '</span><span class="',
  '">',
  '</span><p class="desc">',
  '</p></div>',
];

const SHELL_TMPL = [
  '<div class="ssr-catalogue"><header><h1>Store Catalogue (',
  ' items)</h1><span class="total-val">Total: $',
  '</span></header><main class="catalogue-grid">',
  '</main></div>',
];

function renderCatalogueTree(items: readonly ProductItem[]) {
  let total = 0;
  for (let i = 0; i < items.length; i++) total += items[i]!.price;
  const totalValue = Math.round(total * 100) / 100;

  return solidServer.ssr(
    SHELL_TMPL,
    items.length,
    totalValue,
    items.map((p) =>
      solidServer.ssr(
        CARD_TMPL,
        solidServer.escape(p.sku),
        solidServer.escape(p.name),
        p.price,
        p.rating,
        p.inStock ? 'stock in' : 'stock out',
        p.inStock ? 'In Stock' : 'Out of Stock',
        solidServer.escape(p.description)
      )
    )
  );
}

export function renderToString(payload?: unknown): string {
  const items = resolveItems(payload);
  return solidServer.renderToString(() => renderCatalogueTree(items));
}

export function renderToStream(payload?: unknown): ReadableStream<Uint8Array> {
  const items = resolveItems(payload);
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const stream = solidServer.renderToStream(() => renderCatalogueTree(items));
  stream.pipeTo(writable);
  return readable;
}
