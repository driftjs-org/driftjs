/**
 * @file ssr-entry.ts
 * Vue 3.5 headless SSR and streaming renderer using @vue/server-renderer.
 */

import { generateProductCatalogue, type ProductItem } from 'driftjs-benchmark-core';
import { computed, createSSRApp, defineComponent, h } from 'vue';
import { renderToString as vueRenderToString, renderToWebStream } from 'vue/server-renderer';

function resolveItems(payload?: unknown): readonly ProductItem[] {
  if (Array.isArray(payload)) return payload as ProductItem[];
  const count =
    payload && typeof payload === 'object' && typeof (payload as { count?: unknown }).count === 'number'
      ? (payload as { count: number }).count
      : 50;
  return generateProductCatalogue(count, 42);
}

const CatalogueComponent = defineComponent({
  props: {
    items: {
      type: Array as () => readonly ProductItem[],
      required: true,
    },
  },
  setup(props) {
    const totalValue = computed(() => {
      let sum = 0;
      for (let i = 0; i < props.items.length; i++) sum += props.items[i]!.price;
      return Math.round(sum * 100) / 100;
    });

    return () =>
      h('div', { class: 'ssr-catalogue' }, [
        h('header', [
          h('h1', `Store Catalogue (${props.items.length} items)`),
          h('span', { class: 'total-val' }, `Total: $${totalValue.value}`),
        ]),
        h(
          'main',
          { class: 'catalogue-grid' },
          props.items.map((p) =>
            h('div', { key: p.id, class: 'product-card', 'data-sku': p.sku }, [
              h('h3', p.name),
              h('span', { class: 'price' }, `$${p.price}`),
              h('span', { class: 'rating' }, String(p.rating)),
              h('span', { class: p.inStock ? 'stock in' : 'stock out' }, p.inStock ? 'In Stock' : 'Out of Stock'),
              h('p', { class: 'desc' }, p.description),
            ])
          )
        ),
      ]);
  },
});

export async function renderToString(payload?: unknown): Promise<string> {
  const items = resolveItems(payload);
  const app = createSSRApp(CatalogueComponent, { items });
  return vueRenderToString(app);
}

export function renderToStream(payload?: unknown): ReadableStream<Uint8Array> {
  const items = resolveItems(payload);
  const app = createSSRApp(CatalogueComponent, { items });
  return renderToWebStream(app) as ReadableStream<Uint8Array>;
}
