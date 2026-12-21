/**
 * @file ssr-entry.tsx
 * React 19 headless SSR and streaming renderer.
 */

import { generateProductCatalogue, type ProductItem } from 'driftjs-benchmark-core';
import React from 'react';
import { renderToReadableStream, renderToString as reactRenderToString } from 'react-dom/server';

function resolveItems(payload?: unknown): readonly ProductItem[] {
  if (Array.isArray(payload)) return payload as ProductItem[];
  const count =
    payload && typeof payload === 'object' && typeof (payload as { count?: unknown }).count === 'number'
      ? (payload as { count: number }).count
      : 50;
  return generateProductCatalogue(count, 42);
}

function CatalogueApp({ items }: { items: readonly ProductItem[] }) {
  let total = 0;
  for (let i = 0; i < items.length; i++) total += items[i]!.price;
  const totalValue = Math.round(total * 100) / 100;

  return (
    <div className="ssr-catalogue">
      <header>
        <h1>Store Catalogue ({items.length} items)</h1>
        <span className="total-val">Total: ${totalValue}</span>
      </header>
      <main className="catalogue-grid">
        {items.map((p) => (
          <div key={p.id} className="product-card" data-sku={p.sku}>
            <h3>{p.name}</h3>
            <span className="price">${p.price}</span>
            <span className="rating">{p.rating}</span>
            <span className={p.inStock ? 'stock in' : 'stock out'}>
              {p.inStock ? 'In Stock' : 'Out of Stock'}
            </span>
            <p className="desc">{p.description}</p>
          </div>
        ))}
      </main>
    </div>
  );
}

export function renderToString(payload?: unknown): string {
  const items = resolveItems(payload);
  return reactRenderToString(<CatalogueApp items={items} />);
}

export function renderToStream(payload?: unknown): Promise<ReadableStream<Uint8Array>> {
  const items = resolveItems(payload);
  return renderToReadableStream(<CatalogueApp items={items} />);
}
