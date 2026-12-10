import { describe, expect, it } from 'vitest';
import { renderToString } from '../src/ssr-entry.js';

describe('SolidJS SSR Entry', () => {
  it('renders product catalogue to HTML string via solid-js/web', () => {
    const html = renderToString();
    expect(html).toContain('Store Catalogue');
    expect(html).toContain('product-card');
  });
});
