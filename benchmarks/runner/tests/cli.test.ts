import { describe, expect, it } from 'vitest';
import { parseCliArgs } from '../src/cli.js';

describe('parseCliArgs', () => {
  it('returns default options when no arguments are provided', () => {
    const opts = parseCliArgs([]);
    expect(opts.frameworks).toHaveLength(6);
    expect(opts.categories).toHaveLength(8);
    expect(opts.headless).toBe(true);
    expect(opts.browser).toBe('chromium');
  });

  it('filters frameworks correctly from CLI flags', () => {
    const opts = parseCliArgs(['--frameworks=drift,solid']);
    expect(opts.frameworks).toEqual(['drift', 'solid']);
  });

  it('filters categories correctly from CLI flags', () => {
    const opts = parseCliArgs(['--categories=basic_reactivity,ssr_hydration']);
    expect(opts.categories).toEqual(['basic_reactivity', 'ssr_hydration']);
  });

  it('handles iterations, warmup, and headed mode flags', () => {
    const opts = parseCliArgs([
      '--iterations=25',
      '--warmup=5',
      '--headed',
      '--browser=firefox',
      '--output=custom.json',
      '--verbose',
    ]);

    expect(opts.iterations).toBe(25);
    expect(opts.warmup).toBe(5);
    expect(opts.headless).toBe(false);
    expect(opts.browser).toBe('firefox');
    expect(opts.outputFile).toBe('custom.json');
    expect(opts.verbose).toBe(true);
  });
});
