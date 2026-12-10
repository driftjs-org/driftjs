/**
 * @file ssr-entry.ts
 * Vanilla JS headless SSR and streaming renderer.
 */

import { generateProductCatalogue, type ProductItem } from 'driftjs-benchmark-core';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function resolveItems(payload?: unknown): readonly ProductItem[] {
  if (Array.isArray(payload)) return payload as ProductItem[];
  const count =
    payload && typeof payload === 'object' && typeof (payload as { count?: unknown }).count === 'number'
      ? (payload as { count: number }).count
      : 50;
  return generateProductCatalogue(count, 42);
}

export function renderToString(payload?: unknown): string {
  const items = resolveItems(payload);
  let total = 0;
  for (let i = 0; i < items.length; i++) total += items[i]!.price;
  const totalValue = Math.round(total * 100) / 100;

  const cards = items
    .map(
      (p) =>
        `<div class="product-card" data-sku="${escapeHtml(p.sku)}"><h3>${escapeHtml(p.name)}</h3><span class="price">$${p.price}</span><span class="rating">${p.rating}</span><span class="stock ${p.inStock ? 'in' : 'out'}">${p.inStock ? 'In Stock' : 'Out of Stock'}</span><p class="desc">${escapeHtml(p.description)}</p></div>`
    )
    .join('');

  return `<!DOCTYPE html><div class="ssr-catalogue"><header><h1>Store Catalogue (${items.length} items)</h1><span class="total-val">Total: $${totalValue}</span></header><main class="catalogue-grid">${cards}</main></div>`;
}

export function renderToStream(payload?: unknown): ReadableStream<Uint8Array> {
  const items = resolveItems(payload);
  const encoder = new TextEncoder();

  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(
        encoder.encode(`<div id="app"><header><h1>Store Catalogue (${items.length} items)</h1></header><main class="catalogue-grid">`)
      );
      queueMicrotask(() => {
        const cards = items
          .map(
            (p) =>
              `<div class="product-card" data-sku="${escapeHtml(p.sku)}"><h3>${escapeHtml(p.name)}</h3><span class="price">$${p.price}</span><p class="desc">${escapeHtml(p.description)}</p></div>`
          )
          .join('');
        controller.enqueue(encoder.encode(`${cards}</main></div>`));
        controller.close();
      });
    },
  });
}
