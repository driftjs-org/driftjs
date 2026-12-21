import { describe, expect, it } from 'vitest';
import { runAotCompilerBenchmark } from '../src/compiler/compiler-runner.js';

describe('runAotCompilerBenchmark', () => {
  it('compiles real .drift SFC fixtures and measures throughput and bytecode size', async () => {
    const res = await runAotCompilerBenchmark({ iterations: 5, warmup: 1 });
    expect(res.duration_ms).toBeGreaterThan(0);
    expect(res.ops_per_sec).toBeGreaterThan(0);
    expect(res.bytecode_bytes).toBeGreaterThan(100);
  });
});
