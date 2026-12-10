import { describe, expect, it } from 'vitest';
import { renderToStream, renderToString } from '../src/ssr-entry.js';

describe('DriftJS SSR Entry', () => {
  it('compiles HydrCataloguePage.drift and renders product catalogue with derived total', () => {
    const html = renderToString({ count: 10 });
    expect(html).toContain('Store Catalogue (10 items)');
    expect(html).toContain('product-card');
    expect(html).toContain('Total: $');
  });

  it('streams HydrStreamPage.drift with shell and async boundary swap', async () => {
    const stream = renderToStream({ count: 5 });
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let html = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      html += decoder.decode(value, { stream: true });
    }
    html += decoder.decode();

    expect(html).toContain('Store Catalogue (5 items)');
    expect(html).toContain('Featured: Flash Deal');
  });
});
