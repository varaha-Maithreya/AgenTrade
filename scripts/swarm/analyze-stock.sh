#!/usr/bin/env bash
# =========================================================================
# AgenTrade Swarm — Stock Analysis Swarm (Parallel Research)
# =========================================================================
# Spawns multiple CLI agents in parallel to analyze a stock from different
# angles, then merges results. Uses FREE-tier models for data gathering
# and STANDARD for synthesis.
#
# Usage: ./analyze-stock.sh AAPL
# =========================================================================

set -euo pipefail

TICKER="${1:?Usage: $0 <TICKER>}"
TICKER=$(echo "$TICKER" | tr '[:lower:]' '[:upper:]')
API_URL="${AGENTRADE_API_URL:-http://localhost:3001}"
API_KEY="${AGENTRADE_API_KEY:-your_secure_trader_key_here}"
OUTPUT_DIR="./swarm-output/${TICKER}-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$OUTPUT_DIR"

echo "=== AgenTrade Swarm: Analyzing $TICKER ==="
echo "Output: $OUTPUT_DIR"

# Helper: call AgenTrade API
api_call() {
  local endpoint="$1"
  shift
  curl -s -H "X-TRADER-KEY: $API_KEY" -H "Content-Type: application/json" \
    "${API_URL}${endpoint}" "$@"
}

# ── Phase 1: Parallel Data Gathering (FREE tier) ──────────────────────
echo "[Phase 1] Parallel data gathering..."

# Agent 1: Price & quote data
(
  echo "--- Price Agent ---"
  api_call "/prices/quote/${TICKER}" > "$OUTPUT_DIR/price.json" 2>/dev/null
  echo "Price data saved"
) &
PID_PRICE=$!

# Agent 2: News & sentiment
(
  echo "--- News Agent ---"
  api_call "/news/search?q=${TICKER}&limit=10" > "$OUTPUT_DIR/news.json" 2>/dev/null
  echo "News data saved"
) &
PID_NEWS=$!

# Agent 3: Quant models (GARCH + Kalman + HMM)
(
  echo "--- Quant Agent ---"
  api_call "/quant/garch/${TICKER}" > "$OUTPUT_DIR/garch.json" 2>/dev/null
  api_call "/quant/kalman/${TICKER}" > "$OUTPUT_DIR/kalman.json" 2>/dev/null
  api_call "/quant/hmm/${TICKER}" > "$OUTPUT_DIR/hmm.json" 2>/dev/null
  echo "Quant data saved"
) &
PID_QUANT=$!

# Agent 4: Regression + Monte Carlo
(
  echo "--- Forecast Agent ---"
  api_call "/quant/regression/${TICKER}" > "$OUTPUT_DIR/regression.json" 2>/dev/null
  api_call "/quant/monte-carlo/${TICKER}" > "$OUTPUT_DIR/montecarlo.json" 2>/dev/null
  echo "Forecast data saved"
) &
PID_FORECAST=$!

# Wait for all parallel agents
wait $PID_PRICE $PID_NEWS $PID_QUANT $PID_FORECAST
echo "[Phase 1] All agents completed"

# ── Phase 2: Synthesis (STANDARD tier via Gemini or Copilot) ──────────
echo "[Phase 2] Synthesizing analysis..."

# Merge all data into a single context file
cat > "$OUTPUT_DIR/context.json" << EOF
{
  "ticker": "$TICKER",
  "timestamp": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "price": $(cat "$OUTPUT_DIR/price.json" 2>/dev/null || echo '{}'),
  "news": $(cat "$OUTPUT_DIR/news.json" 2>/dev/null || echo '[]'),
  "garch": $(cat "$OUTPUT_DIR/garch.json" 2>/dev/null || echo '{}'),
  "kalman": $(cat "$OUTPUT_DIR/kalman.json" 2>/dev/null || echo '{}'),
  "hmm": $(cat "$OUTPUT_DIR/hmm.json" 2>/dev/null || echo '{}'),
  "regression": $(cat "$OUTPUT_DIR/regression.json" 2>/dev/null || echo '{}'),
  "montecarlo": $(cat "$OUTPUT_DIR/montecarlo.json" 2>/dev/null || echo '{}')
}
EOF

# Use the AgenTrade chat endpoint to synthesize (uses Gemini internally)
SYNTHESIS=$(api_call "/chat" -X POST -d "{
  \"message\": \"Analyze $TICKER comprehensively using all this data. Give a BUY/HOLD/SELL verdict with confidence level, key signals, risk factors, and price targets.\",
  \"context\": $(cat "$OUTPUT_DIR/context.json")
}")

echo "$SYNTHESIS" > "$OUTPUT_DIR/report.json"

# Extract and display the report
echo ""
echo "============================================"
echo "  AGENTRADE SWARM REPORT: $TICKER"
echo "============================================"
echo "$SYNTHESIS" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('response','No response'))" 2>/dev/null || echo "$SYNTHESIS"
echo ""
echo "Full output: $OUTPUT_DIR/"
echo "============================================"
