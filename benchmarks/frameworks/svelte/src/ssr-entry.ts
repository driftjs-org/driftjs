/**
 * @file ssr-entry.ts
 * Svelte 5 headless SSR and streaming renderer using svelte/compiler & svelte/server.
 */

import { generateProductCatalogue, type ProductItem } from 'driftjs-benchmark-core';
import { compile } from 'svelte/compiler';
import { render } from 'svelte/server';
import * as svelteInternalServer from 'svelte/internal/server';

const SVELTE_SSR_SOURCE = `
<script>
  let { items = [], title = 'Store Catalogue' } = $props();
  let totalValue = $derived.by(() => {
    let sum = 0;
    for (let i = 0; i < items.length; i++) sum += items[i].price;
    return Math.round(sum * 100) / 100;
  });
</script>

<div class="ssr-catalogue">
  <header>
    <h1>{title} ({items.length} items)</h1>
    <span class="total-val">Total: \${totalValue}</span>
  </header>
  <main class="catalogue-grid">
    {#each items as item (item.id)}
      <div class="product-card" data-sku={item.sku}>
        <h3>{item.name}</h3>
        <span class="price">\${item.price}</span>
        <span class="rating">{item.rating}</span>
        {#if item.inStock}
          <span class="stock in">In Stock</span>
        {:else}
          <span class="stock out">Out of Stock</span>
        {/if}
        <p class="desc">{item.description}</p>
      </div>
    {/each}
  </main>
</div>
`;

let compiledSsrFn: ((renderer: unknown, props: Record<string, unknown>) => void) | null = null;

function getSsrComponent() {
  if (compiledSsrFn) return compiledSsrFn;
  const compiled = compile(SVELTE_SSR_SOURCE, { generate: 'server', filename: 'SsrCatalogue.svelte' });
  const body = compiled.js.code
    .replace(/import\s+\*\s+as\s+\$\s+from\s+['"]svelte\/internal\/server['"];?/, '')
    .replace(/export\s+default\s+function\s+\w+/, 'return function SsrCatalogue');
  compiledSsrFn = new Function('$', body)(svelteInternalServer);
  return compiledSsrFn!;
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
  const Component = getSsrComponent();
  const out = render(Component as any, { props: { items, title: 'Store Catalogue' } });
  return out.body ?? out.html ?? '';
}

export function renderToStream(payload?: unknown): ReadableStream<Uint8Array> {
  const html = renderToString(payload);
  const encoder = new TextEncoder();
  const mid = Math.floor(html.length / 2);

  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(html.slice(0, mid)));
      queueMicrotask(() => {
        controller.enqueue(encoder.encode(html.slice(mid)));
        controller.close();
      });
    },
  });
}
