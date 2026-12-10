import { describe, expect, it } from 'vitest';
import { renderToString } from '../src/ssr-entry.js';

describe('React 19 SSR Entry', () => {
  it('renders product catalogue to HTML string via react-dom/server', () => {
    const html = renderToString();
    expect(html).toContain('Store Catalogue');
    expect(html).toContain('product-card');
  });
});
