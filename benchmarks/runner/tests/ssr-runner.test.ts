import { describe, expect, it } from 'vitest';
import { runSsrBenchmark, runSsrStreamBenchmark } from '../src/ssr/ssr-runner.js';

describe('runSsrBenchmark', () => {
  it('measures render throughput, p99 latency, and payload size', async () => {
    const mockRenderFn = (payload: unknown) => {
      return `<div><h1>Product List</h1><p>Items: ${JSON.stringify(payload)}</p></div>`;
    };

    const result = await runSsrBenchmark({
      renderFn: mockRenderFn,
      payload: { count: 10 },
      iterations: 50,
      warmup: 5,
    });

    expect(result.req_per_sec).toBeGreaterThan(0);
    expect(result.duration_ms).toBeGreaterThanOrEqual(0);
    expect(result.payload_bytes).toBeGreaterThan(0);
  });

  it('measures real ReadableStream TTFB and completion time', async () => {
    const streamFn = () =>
      new ReadableStream<Uint8Array>({
        start(controller) {
          const enc = new TextEncoder();
          controller.enqueue(enc.encode('<div>shell</div>'));
          setTimeout(() => {
            controller.enqueue(enc.encode('<div>chunk</div>'));
            controller.close();
          }, 2);
        },
      });

    const result = await runSsrStreamBenchmark({
      streamFn,
      payload: null,
      iterations: 5,
      warmup: 1,
    });

    expect(result.ttfb_ms).toBeGreaterThanOrEqual(0);
    expect(result.stream_completion_ms).toBeGreaterThanOrEqual(result.ttfb_ms!);
    expect(result.payload_bytes).toBe(Buffer.byteLength('<div>shell</div><div>chunk</div>', 'utf8'));
  });
});
