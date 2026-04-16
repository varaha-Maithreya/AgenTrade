# Stock Analysis Skill

When analyzing a stock ticker, follow this protocol:

## Quick Analysis (< 30 seconds)
1. Call `get_price` for current quote
2. Call `get_hmm_regime` for market regime
3. Call `search_articles` for recent sentiment
4. Synthesize into BUY/HOLD/SELL verdict

## Deep Analysis (full research)
1. **Price Data**: `get_price` → current state
2. **Regime Detection**: `get_hmm_regime` → bull/bear/neutral
3. **Volatility**: `get_garch_volatility` → vol regime and forecast
4. **Trend**: `get_kalman_trend` → filtered trend signal
5. **Forecast**: `get_regression_forecast` → statistical projection
6. **Simulation**: `get_monte_carlo_stock` → probability distribution
7. **News**: `search_articles` + `web_search` → sentiment
8. **Intelligence**: `get_intelligence_report` → full RAG synthesis

## Multi-Stock Comparison
1. Run quick analysis on each ticker
2. Call `compare_relative_value` for pair-wise comparison
3. Call `get_quant_correlation_matrix` with all tickers
4. Rank by composite score

## Output Template
```
## [TICKER] Analysis — [DATE]
**Price**: $X.XX (±X.XX%)  |  **Regime**: [Bull/Bear/Neutral]  |  **Verdict**: [BUY/HOLD/SELL]

### Key Signals
- GARCH Volatility: X.X% (forecast: X.X%)
- Kalman Trend: [Bullish/Bearish/Flat] (confidence: X%)
- Regression Target: $X.XX (R²: X.XX)
- Monte Carlo P50: $X.XX (P10: $X.XX — P90: $X.XX)
- News Sentiment: [Positive/Neutral/Negative] (X articles)

### Risk Factors
- [List key risks]

### Recommendation
[Detailed recommendation with position sizing guidance]
```
