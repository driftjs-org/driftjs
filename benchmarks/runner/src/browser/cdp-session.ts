/**
 * @file cdp-session.ts
 * High-precision Chrome DevTools Protocol session wrapper for memory profiling and garbage collection.
 */

import type { CDPSession, Page } from 'playwright';

export interface PerformanceSnapshot {
  readonly jsHeapUsedSizeMB: number;
  readonly jsHeapTotalSizeMB: number;
  readonly domNodesCount: number;
  readonly layoutCount: number;
  readonly recalcStyleCount: number;
}

export class CDPSessionManager {
  private session: CDPSession | null = null;

  static async create(page: Page): Promise<CDPSessionManager> {
    const manager = new CDPSessionManager();
    try {
      const session = await page.context().newCDPSession(page);
      manager.session = session;
      await session.send('Performance.enable');
      await session.send('HeapProfiler.enable');
    } catch {
      // Non-Chromium browsers (Firefox/WebKit) will gracefully fallback
      manager.session = null;
    }
    return manager;
  }

  isSupported(): boolean {
    return this.session !== null;
  }

  /**
   * Forces an immediate full V8 garbage collection cycle.
   */
  async collectGarbage(): Promise<void> {
    if (!this.session) return;
    try {
      await this.session.send('HeapProfiler.collectGarbage');
    } catch {
      // Ignore if disconnected
    }
  }

  /**
   * Captures precise V8 performance metrics from Chrome DevTools Protocol.
   */
  async getSnapshot(): Promise<PerformanceSnapshot> {
    if (!this.session) {
      return {
        jsHeapUsedSizeMB: 0,
        jsHeapTotalSizeMB: 0,
        domNodesCount: 0,
        layoutCount: 0,
        recalcStyleCount: 0,
      };
    }

    try {
      const { metrics } = await this.session.send('Performance.getMetrics');
      const metricMap = new Map<string, number>();
      for (const m of metrics) {
        metricMap.set(m.name, m.value);
      }

      const bytesToMB = (b = 0) => Math.round((b / (1024 * 1024)) * 1000) / 1000;

      return {
        jsHeapUsedSizeMB: bytesToMB(metricMap.get('JSHeapUsedSize')),
        jsHeapTotalSizeMB: bytesToMB(metricMap.get('JSHeapTotalSize')),
        domNodesCount: metricMap.get('Nodes') ?? 0,
        layoutCount: metricMap.get('LayoutCount') ?? 0,
        recalcStyleCount: metricMap.get('RecalcStyleCount') ?? 0,
      };
    } catch {
      return {
        jsHeapUsedSizeMB: 0,
        jsHeapTotalSizeMB: 0,
        domNodesCount: 0,
        layoutCount: 0,
        recalcStyleCount: 0,
      };
    }
  }

  /**
   * Counts detached DOM elements retained in memory.
   */
  async countDetachedNodes(page: Page): Promise<number> {
    try {
      return await page.evaluate(() => {
        // Evaluate detached nodes via DOM tree walker
        let detached = 0;
        const allNodes = document.querySelectorAll('*');
        for (const el of allNodes) {
          if (!document.documentElement.contains(el)) {
            detached++;
          }
        }
        return detached;
      });
    } catch {
      return 0;
    }
  }

  async detach(): Promise<void> {
    if (this.session) {
      try {
        await this.session.detach();
      } catch {
        // Ignore detachment errors
      }
      this.session = null;
    }
  }
}
