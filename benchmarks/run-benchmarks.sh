#!/usr/bin/env bash
set -e

# ==============================================================================
# Holistic Frontend Framework Benchmark Suite Orchestrator
# ==============================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

echo "------------------------------------------------------------------------"
echo "  Executing Holistic Framework Benchmark Suite"
echo "------------------------------------------------------------------------"

cd "$ROOT_DIR"

# 1. Run Benchmark Engine via tsx
./node_modules/.bin/tsx benchmarks/runner/src/cli-runner.ts "$@"

# 2. Build Dashboard Assets
echo "▶ Building dashboard assets..."
cd "$ROOT_DIR/benchmarks/runner/app"
"$ROOT_DIR/node_modules/.bin/vite" build

echo "------------------------------------------------------------------------"
echo "✓ Benchmarks completed. Launch dashboard with: pnpm bench:dashboard"
echo "------------------------------------------------------------------------"
