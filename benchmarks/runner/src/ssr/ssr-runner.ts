/**
 * @file ssr-runner.ts
 * Headless server-side rendering throughput, latency, and streaming execution engine.
 */

import { calculateStats } from 'driftjs-benchmark-core';
import type { IterationMetrics } from '../types.js';

export interface SsrRenderFn {
  (payload: unknown): Promise<string> | string;
}

export type SsrStreamOutput =
  | ReadableStream<Uint8Array | string>
  | AsyncIterable<Uint8Array | string>
  | Promise<ReadableStream<Uint8Array | string> | string>
  | string;

export interface SsrStreamFn {
  (payload: unknown): SsrStreamOutput;
}

export interface SsrBenchmarkOptions {
  readonly renderFn: SsrRenderFn;
  readonly payload: unknown;
  readonly iterations?: number;
  readonly warmup?: number;
}

export interface SsrStreamBenchmarkOptions {
  readonly streamFn: SsrStreamFn;
  readonly payload: unknown;
  readonly iterations?: number;
  readonly warmup?: number;
}

async function consumeStreamOutput(
  output: SsrStreamOutput
): Promise<{ ttfbMs: number; completionMs: number; bytes: number }> {
  const t0 = performance.now();
  const resolved = await output;

  if (typeof resolved === 'string') {
    const done = performance.now() - t0;
    return {
      ttfbMs: done,
      completionMs: done,
      bytes: Buffer.byteLength(resolved, 'utf8'),
    };
  }

  let firstChunkAt: number | null = null;
  let totalBytes = 0;

  if (resolved && typeof (resolved as ReadableStream<Uint8Array | string>).getReader === 'function') {
    const reader = (resolved as ReadableStream<Uint8Array | string>).getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (firstChunkAt === null) {
        firstChunkAt = performance.now();
      }
      if (typeof value === 'string') {
        totalBytes += Buffer.byteLength(value, 'utf8');
      } else if (value) {
        totalBytes += value.byteLength;
      }
    }
  } else if (resolved && Symbol.asyncIterator in (resolved as object)) {
    for await (const chunk of resolved as AsyncIterable<Uint8Array | string>) {
      if (firstChunkAt === null) {
        firstChunkAt = performance.now();
      }
      if (typeof chunk === 'string') {
        totalBytes += Buffer.byteLength(chunk, 'utf8');
      } else if (chunk) {
        totalBytes += chunk.byteLength;
      }
    }
  }

  const end = performance.now();
  const completionMs = end - t0;
  const ttfbMs = firstChunkAt !== null ? firstChunkAt - t0 : completionMs;
  return { ttfbMs, completionMs, bytes: totalBytes };
}

export async function runSsrBenchmark(
  options: SsrBenchmarkOptions
): Promise<IterationMetrics> {
  const { renderFn, payload, iterations = 150, warmup = 20 } = options;

  for (let w = 0; w < warmup; w++) {
    await renderFn(payload);
  }

  if (globalThis.gc) {
    globalThis.gc();
  }
  const memBefore = process.memoryUsage().rss / (1024 * 1024);

  const latencies: number[] = [];
  let lastOutput = '';
  const benchStart = performance.now();

  for (let i = 0; i < iterations; i++) {
    const t0 = performance.now();
    lastOutput = await renderFn(payload);
    const t1 = performance.now();
    latencies.push(t1 - t0);
  }

  const benchEnd = performance.now();
  const totalDurationSec = Math.max(0.0001, (benchEnd - benchStart) / 1000);
  const memAfter = process.memoryUsage().rss / (1024 * 1024);

  const stats = calculateStats(latencies);
  const throughput = Math.round((iterations / totalDurationSec) * 10) / 10;
  const memoryDelta = Math.max(0, Math.round((memAfter - memBefore) * 100) / 100);
  const payloadBytes = Buffer.byteLength(lastOutput, 'utf8');

  return {
    duration_ms: stats.mean,
    req_per_sec: throughput,
    p99_latency_ms: stats.p99,
    memory_rss_mb: memoryDelta,
    payload_bytes: payloadBytes,
  };
}

export async function runSsrStreamBenchmark(
  options: SsrStreamBenchmarkOptions
): Promise<IterationMetrics> {
  const { streamFn, payload, iterations = 80, warmup = 10 } = options;

  for (let w = 0; w < warmup; w++) {
    await consumeStreamOutput(streamFn(payload));
  }

  const ttfbs: number[] = [];
  const completions: number[] = [];
  let lastBytes = 0;

  for (let i = 0; i < iterations; i++) {
    const res = await consumeStreamOutput(streamFn(payload));
    ttfbs.push(res.ttfbMs);
    completions.push(res.completionMs);
    lastBytes = res.bytes;
  }

  const ttfbStats = calculateStats(ttfbs);
  const compStats = calculateStats(completions);

  return {
    duration_ms: compStats.mean,
    ttfb_ms: ttfbStats.mean,
    stream_completion_ms: compStats.mean,
    payload_bytes: lastBytes,
  };
}
