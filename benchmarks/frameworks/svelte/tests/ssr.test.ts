import { describe, expect, it } from 'vitest';
import { renderToString } from '../src/ssr-entry.js';

describe('Svelte 5 SSR Entry', () => {
  it('renders product catalogue to HTML string', () => {
    const html = renderToString();
    expect(html).toContain('Store Catalogue');
    expect(html).toContain('product-card');
  });
});
