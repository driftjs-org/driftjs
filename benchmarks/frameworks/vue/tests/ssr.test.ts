import { describe, expect, it } from 'vitest';
import { renderToString } from '../src/ssr-entry.js';

describe('Vue 3.5 SSR Entry', () => {
  it('renders product catalogue to HTML string via vue/server-renderer', async () => {
    const html = await renderToString();
    expect(html).toContain('Store Catalogue');
    expect(html).toContain('product-card');
  });
});
