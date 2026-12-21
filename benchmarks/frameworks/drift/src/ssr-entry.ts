/**
 * @file ssr-entry.ts
 * DriftJS headless server-side and streaming renderer compiling real .drift SFCs.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateProductCatalogue, type ProductItem } from 'driftjs-benchmark-core';
import { compile, type CompiledModule } from 'driftjs-compiler';
import {
  renderToStream as driftRenderToStream,
  renderToString as driftRenderToString,
  type DriftStream,
} from 'driftjs-ssr';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CATALOGUE_SFC_PATH = path.resolve(__dirname, 'scenarios/hydration/HydrCataloguePage.drift');
const STREAM_SFC_PATH = path.resolve(__dirname, 'scenarios/hydration/HydrStreamPage.drift');

let compiledCatalogue: CompiledModule | null = null;
let compiledStream: CompiledModule | null = null;

function instantiateModuleFunctions(obj: any, visited = new Set<any>()): void {
  if (!obj || typeof obj !== 'object' || visited.has(obj)) return;
  visited.add(obj);

  if (typeof obj.__drift_fn__ === 'string') {
    obj.__drift_fn__ = new Function(`return (${obj.__drift_fn__})`)();
  }
  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) {
      instantiateModuleFunctions(obj[i], visited);
    }
  } else {
    for (const key of Object.keys(obj)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      instantiateModuleFunctions(obj[key], visited);
    }
  }
}

function compileExecutable(filePath: string): CompiledModule {
  const mod = compile(fs.readFileSync(filePath, 'utf8'));
  instantiateModuleFunctions(mod);
  return mod;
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
  if (!compiledCatalogue) {
    compiledCatalogue = compileExecutable(CATALOGUE_SFC_PATH);
  }

  const items = resolveItems(payload);
  const title = 'Store Catalogue';

  return driftRenderToString(compiledCatalogue, {
    props: { items, title },
    scope: { items, title },
  });
}

export function renderToStream(payload?: unknown): DriftStream {
  if (!compiledStream) {
    compiledStream = compileExecutable(STREAM_SFC_PATH);
  }

  const items = resolveItems(payload);
  const deferredDeals = new Promise<string>((resolve) => {
    queueMicrotask(() => resolve('Flash Deal: 20% off DriftJS Pro Hardware'));
  });

  return driftRenderToStream(compiledStream, {
    props: { items, deferredDeals },
    scope: { items, deferredDeals },
  });
}
