/**
 * @file main.ts
 * Interactive feature-wise results dashboard with leaderboard and scenario matrix table.
 */

import {
  BENCHMARK_CATEGORIES,
  CATEGORY_LABELS,
  FRAMEWORK_IDS,
  SCENARIO_DEFINITIONS,
  isScenarioApplicableToFramework,
  type BenchmarkCategory,
  type FrameworkId,
  type RadarScorecard,
} from 'driftjs-benchmark-core';

interface ResultsPayload {
  readonly timestamp: number;
  readonly scorecards: Record<FrameworkId, RadarScorecard>;
  readonly results: readonly any[];
}

const FRAMEWORK_DISPLAY_NAMES: Record<FrameworkId, string> = {
  drift: 'DriftJS',
  vanilla: 'Vanilla JS',
  react: 'React 19',
  solid: 'SolidJS',
  svelte: 'Svelte 5',
  vue: 'Vue 3.5',
};

const appEl = document.getElementById('app')!;
let activeCategory: BenchmarkCategory | 'all' = 'all';
let showMeasuredOnly = false;
let cachedData: ResultsPayload | null = null;

function formatMetricValue(val: number | undefined, unit: string): string {
  if (val === undefined || isNaN(val)) return 'Pending';
  if (unit === 'ms') {
    return val < 1 ? `${val.toFixed(3)} ms` : `${val.toFixed(2)} ms`;
  }
  if (unit === 'sec') {
    return `${val.toFixed(3)} s`;
  }
  if (unit === 'us') {
    return `${Math.round(val)} μs`;
  }
  if (unit === 'req_per_sec') {
    return `${Math.round(val).toLocaleString()} req/s`;
  }
  if (unit === 'ops_per_sec') {
    return `${Math.round(val).toLocaleString()} ops/s`;
  }
  if (unit === 'kb') {
    return `${val.toFixed(2)} kB`;
  }
  if (unit === 'mb') {
    return `${val.toFixed(2)} MB`;
  }
  if (unit === 'bytes') {
    return `${Math.round(val).toLocaleString()} B`;
  }
  if (unit === 'fps') {
    return `${val.toFixed(1)} FPS`;
  }
  if (unit === 'count') {
    return `${Math.round(val)}`;
  }
  if (unit === 'ratio') {
    return `${val.toFixed(2)}x`;
  }
  if (unit === 'percent') {
    return `${val.toFixed(1)}%`;
  }
  return `${val}`;
}

async function loadData(): Promise<ResultsPayload> {
  if (cachedData) return cachedData;
  const res = await fetch(`/results.json?t=${Date.now()}`);
  if (!res.ok) {
    throw new Error(`Failed to load results.json (HTTP ${res.status}). Run ./benchmarks/run-benchmarks.sh first.`);
  }
  cachedData = await res.json();
  return cachedData!;
}

async function render() {
  let data: ResultsPayload;
  try {
    data = await loadData();
  } catch (err) {
    appEl.innerHTML = `
      <div class="dashboard-container" style="text-align: center; padding: 60px 20px;">
        <h2 style="color: #ef4444; margin-bottom: 16px;">Benchmark Results Missing</h2>
        <p style="color: #9ca3af; margin-bottom: 24px;">${(err as Error).message}</p>
        <button id="refreshBtn" class="refresh-btn">⟳ Try Again</button>
      </div>
    `;
    document.getElementById('refreshBtn')?.addEventListener('click', () => {
      cachedData = null;
      render();
    });
    return;
  }

  const sortedScorecards = Object.values(data.scorecards).sort(
    (a, b) => b.compositeScore - a.compositeScore
  );

  const leaderboardHtml = sortedScorecards
    .map((card, idx) => {
      const rankClass = idx === 0 ? 'rank-1' : idx === 1 ? 'rank-2' : idx === 2 ? 'rank-3' : '';
      return `
      <div class="leaderboard-row">
        <div class="fw-info">
          <div class="rank-badge ${rankClass}">#${idx + 1}</div>
          <div>
            <div class="fw-name">${FRAMEWORK_DISPLAY_NAMES[card.framework] ?? card.framework}</div>
            <div style="font-size: 0.75rem; color: #9ca3af;">
              Basic: ${card.scores.basic_reactivity} · Computed: ${card.scores.computed_reactivity} · Context: ${card.scores.context_props} · SSR: ${card.scores.ssr_hydration} · Compiler: ${card.scores.compiler_build}
            </div>
          </div>
        </div>
        <div class="fw-score-pill">${card.compositeScore}</div>
      </div>
    `;
    })
    .join('');

  const categoriesList: (BenchmarkCategory | 'all')[] = ['all', ...BENCHMARK_CATEGORIES];
  const tabsHtml = categoriesList
    .map((cat) => {
      const activeClass = activeCategory === cat ? 'active' : '';
      const label = cat === 'all' ? 'All Features' : CATEGORY_LABELS[cat];
      return `<button class="tab-btn ${activeClass}" data-cat="${cat}">${label}</button>`;
    })
    .join('');

  const filteredScenarios = SCENARIO_DEFINITIONS.filter((s) => {
    if (activeCategory !== 'all' && s.category !== activeCategory) return false;
    if (showMeasuredOnly) {
      return data.results.some((r) => r.scenario === s.id);
    }
    return true;
  });

  const tableRowsHtml = filteredScenarios
    .map((sc) => {
      const primaryMetric = sc.metrics.find((m) => m.key === sc.primaryMetricKey) ?? sc.metrics[0];
      const primaryUnit = primaryMetric?.unit ?? 'ms';
      const lowerIsBetter = primaryMetric?.lowerIsBetter ?? true;

      const fwMatches: Record<FrameworkId, any> = {} as any;
      const fwValues: Record<FrameworkId, number | undefined> = {} as any;

      for (const fw of FRAMEWORK_IDS) {
        const match = data.results.find((r) => r.framework === fw && r.scenario === sc.id);
        fwMatches[fw] = match;
        if (match && match.stats) {
          const stat = match.stats[sc.primaryMetricKey] ?? Object.values(match.stats)[0];
          fwValues[fw] = stat?.mean;
        } else {
          fwValues[fw] = undefined;
        }
      }

      let bestVal: number | undefined = undefined;
      for (const fw of FRAMEWORK_IDS) {
        const v = fwValues[fw];
        if (v !== undefined) {
          if (bestVal === undefined || (lowerIsBetter ? v < bestVal : v > bestVal)) {
            bestVal = v;
          }
        }
      }

      const fwCells = FRAMEWORK_IDS.map((fw) => {
        if (!isScenarioApplicableToFramework(sc, fw)) {
          return `<td><span class="metric-pending">N/A</span></td>`;
        }
        const val = fwValues[fw];
        if (val === undefined) {
          return `<td><span class="metric-pending">Pending</span></td>`;
        }
        const formatted = formatMetricValue(val, primaryUnit);
        const isBest = bestVal !== undefined && Math.abs(val - bestVal) < 0.001;

        const match = fwMatches[fw];
        const secondaryDetails = sc.metrics
          .filter((m) => m.key !== sc.primaryMetricKey)
          .map((m) => {
            const subVal = match?.stats?.[m.key]?.mean;
            if (subVal === undefined) return '';
            return `${m.key}: ${formatMetricValue(subVal, m.unit)}`;
          })
          .filter(Boolean)
          .join(' · ');

        return `
          <td>
            <div>
              <span class="metric-val">${formatted}</span>
              ${isBest ? '<span class="metric-best">best</span>' : ''}
            </div>
            ${secondaryDetails ? `<div style="font-size: 0.72rem; color: #9ca3af;">${secondaryDetails}</div>` : ''}
          </td>
        `;
      }).join('');

      return `
        <tr>
          <td>
            <div style="font-weight: 600;">${sc.name}</div>
            <div style="font-size: 0.8rem; color: #9ca3af;">${sc.description}</div>
          </td>
          <td>
            <span style="font-family: monospace; font-size: 0.8rem; background: #1f293d; padding: 2px 6px; border-radius: 4px;">
              ${primaryUnit}
            </span>
          </td>
          ${fwCells}
        </tr>
      `;
    })
    .join('');

  appEl.innerHTML = `
    <div class="dashboard-container">
      <header class="hero">
        <div>
          <h1>DriftJS Feature-Wise Benchmark Suite</h1>
          <p>Measuring Basic Reactivity, Computed DAGs, Effects, Context &amp; Props, Control Flow, SSR/Hydration, Router/Memory, and Compiler Scaling</p>
        </div>
        <button id="refreshBtn" class="refresh-btn">⟳ Refresh Data</button>
      </header>

      <div class="card" style="margin-bottom: 24px;">
        <h2>
          <span>Composite Leaderboard</span>
          <span style="font-size: 0.8rem; color: #9ca3af; font-weight: normal;">Normalized Feature Score</span>
        </h2>
        <div class="leaderboard-list">${leaderboardHtml}</div>
      </div>

      <div class="card">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
          <h2>Feature-Wise Benchmark Matrix</h2>
          <div class="view-toggle">
            <button id="toggleFilter" class="view-toggle-btn ${showMeasuredOnly ? 'active' : ''}">
              ${showMeasuredOnly ? '✓ Measured Scenarios' : 'All Scenarios'}
            </button>
          </div>
        </div>
        <div class="tabs-container">${tabsHtml}</div>

        <div class="matrix-table-container">
          <table class="matrix-table">
            <thead>
              <tr>
                <th style="min-width: 320px;">Scenario</th>
                <th>Unit</th>
                ${FRAMEWORK_IDS.map((fw) => `<th>${FRAMEWORK_DISPLAY_NAMES[fw]}</th>`).join('')}
              </tr>
            </thead>
            <tbody>${tableRowsHtml}</tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  document.getElementById('refreshBtn')?.addEventListener('click', async () => {
    cachedData = null;
    await render();
  });

  document.getElementById('toggleFilter')?.addEventListener('click', () => {
    showMeasuredOnly = !showMeasuredOnly;
    render();
  });

  const tabBtns = document.querySelectorAll('.tab-btn');
  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeCategory = btn.getAttribute('data-cat') as BenchmarkCategory | 'all';
      render();
    });
  });
}

render();
