import { describe, expect, it } from 'vitest';
import { renderToString } from '../src/ssr-entry.js';

describe('Vanilla SSR Entry', () => {
  it('renders a product catalogue to HTML string', () => {
    const html = renderToString();
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('Store Catalogue');
    expect(html).toContain('product-card');
  });
});
