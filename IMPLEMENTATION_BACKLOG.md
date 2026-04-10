# GeoThread — Implementation Backlog

> **Generated**: April 5, 2026 | **Last Updated**: April 9, 2026  
> **Status**: Active development backlog — extends `IMPLEMENTATION.md`  
> **Gemini API Key**: ✅ Confirmed present in `apps/api/.env` (line 11: `GEMINI_API_KEY=AIzaSy...`)

---

## Table of Contents

1. [Critical Gaps — Immediate Fixes](#1-critical-gaps--immediate-fixes)
2. [Design Issues](#2-design-issues)
3. [Testing Gaps](#3-testing-gaps)
4. [High-Value Missing Features (P1)](#4-high-value-missing-features-p1)
5. [New Quantitative Models](#5-new-quantitative-models)
6. [AI Tool Integration Architecture](#6-ai-tool-integration-architecture)
7. [GUI Visualization Design](#7-gui-visualization-design)
8. [Longer-Term Backlog (P2)](#8-longer-term-backlog-p2)
9. [Kanban Board](#9-kanban-board)

---

## 1. Critical Gaps — Immediate Fixes

These items block correct operation or are security/reliability concerns.

| ID   | Issue | File(s) | Fix |
|------|-------|---------|-----|
| B01  | **No `.env.example` with Gemini key documented** | `.env.example` | Add `GEMINI_API_KEY=`, `GEMINI_MODEL=gemini-2.0-flash`, `GEMINI_EMBEDDING_MODEL=text-embedding-004` |
| B02  | **`node-exporter` missing from docker-compose** | `docker-compose.yml` | Add `prom/node-exporter:latest` service; Grafana CPU/memory panels are blank without it |
| B03  | **`console.log` throughout production code** | 19 matches in `apps/api/src/` | Replace with `new Logger('ServiceName')` — violates project coding standard |
| B04  | **No BullMQ dead-letter queue or retry config** | `apps/api/src/ingestion/` | Configure `{ attempts: 3, backoff: { type: 'exponential', delay: 5000 } }` on queue; add `failed` event listener |
| B05  | **`baseUrl` deprecated in tsconfig** | `apps/api/tsconfig.json` | Add `"ignoreDeprecations": "6.0"` to `compilerOptions`; will break in TypeScript 7.0 |
| B06  | **RAG service still references Ollama** | `apps/api/src/search/rag.service.ts` | Replace Ollama embedding call with `GeminiService.embed()` using `text-embedding-004` model |
| B07  | ✅ **Chat page references Ollama in UI copy** | `apps/web/src/app/chat/page.tsx` | FIXED April 9 — Changed to "Powered by Gemini 2.0 Flash with live tool calls" |
| B08  | **All API endpoints are fully public** | All controllers | Add `JwtAuthGuard` to sensitive endpoints (portfolio, watchlist, signals alerts) or document as single-user intentional |
| B09  | **Redis keys not namespaced** | `apps/api/src/ingestion/` | Prefix all Redis keys with `geothread:` — e.g., `geothread:dedup:${hash}`, `geothread:velocity:${ticker}` |
| B10  | **No signal cleanup job** | `apps/api/src/signals/` | Add `@Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)` that deletes signals older than 7 days; prevents unbounded DB growth |

---

## 2. Design Issues

Issues that don't block operation but impact reliability, maintainability, or correctness.

| ID   | Issue | Location | Recommended Fix |
|------|-------|----------|-----------------|
| B11  | **Price data dual-sourcing** | FMP (live quotes) vs Python/yfinance (price history) | Standardize: use FMP for reliable data but yfinance for filling the gaps. Prioritize FMP for individual stock research and analysis. |
| B12  | **NLP service is hard dependency** | `apps/api/src/ingestion/processor/` | If Python service is down, entire signal pipeline stops. Add graceful degradation: skip NLP if unavailable, queue for retry and rely on quants for basic signals but show that its basic mode.  |
| B13  | **`any` type in risk page** | `apps/web/src/app/risk/page.tsx` line 47 | Type as `PositionSizeResult` matching the `/api/risk/position-size` response shape |
| B14  | **`any` type in price chart** | `apps/web/src/components/analysis/price-chart.tsx` line 17 | Type as `IChartApi` from `lightweight-charts` |
| B15  | **`shadcn/ui` not installed** | `apps/web/package.json` | Either `npx shadcn@latest init` to add it, or remove the reference from `copilot-instructions.md` |
| B16  | **Ingestion sources have silent retry-loop exits** | `apps/api/src/ingestion/sources/{earnings,dividends,darkpool,crypto,options-flow,fred,ipo,sec-edgar}/` | Add proper try/catch with Logger.error and structured error reporting |
| B17  | **No distributed tracing** | Cross-service requests | Add correlation IDs via NestJS interceptor — propagate `x-request-id` from NestJS → Python NLP service |
| B18  | **`ArticleEmbedding` table is never populated** | `apps/api/src/search/` | Semantic search UI exists but embeddings are never generated; RAG always falls back to TF-IDF |
| B19  | **No `node-exporter` in docker-compose** | `docker-compose.yml` | Grafana node CPU/memory can't function without it; add service |
| B20  | **IMPLEMENTATION.md still references Ollama as the LLM** | `IMPLEMENTATION.md` | (FIXED) Architecture diagram, env vars table, and "How to Run" section should be updated to Gemini |

---

## 3. Testing Gaps

| Layer | Current State | Gap | Recommended Action |
|-------|--------------|-----|-------------------|
| **Backend unit tests** | Unit tests created for formula.spec.ts, technical.service.spec.ts, risk.service.spec.ts, backtest.service.spec.ts | Service integration tests, E2E coverage for signals/news/portfolio still missing | Add Jest unit tests for `scoring/formula.ts`, `technical.service.ts`, `risk.service.ts`, `quant/backtest.service.ts` |
| **Frontend API client** | Unit tests created for api.test.ts, ChatPanel.test.tsx, AddTickerModal.test.tsx, holdings-table.test.tsx | Dashboard, analysis, signals, news, risk page tests still missing | Add Vitest + RTL page tests with MSW for API mocking |
| **Python integration** | Mock-only | Tests mock transformers — never tests real FinBERT inference path | Add an integration test suite (skipped by default) that runs real models when `RUN_INTEGRATION_TESTS=true` |
| **Scoring formula** | Untested | The core deterministic scoring formula is the heart of the platform; 0 tests | Add property-based tests: given known inputs, assert score is in expected range and direction |

### Priority Test Files to Create

```
✅ apps/api/src/signals/scoring/__tests__/formula.spec.ts
✅ apps/api/src/technical/__tests__/technical.service.spec.ts
✅ apps/api/src/risk/__tests__/risk.service.spec.ts
✅ apps/api/src/quant/__tests__/backtest.service.spec.ts
⬜ apps/api/src/quant/__tests__/garch.service.spec.ts       (new - B27)
⬜ apps/api/src/quant/__tests__/hmm.service.spec.ts         (new - B28)
✅ apps/web/src/lib/__tests__/api.test.ts
✅ apps/web/src/components/chat/__tests__/ChatPanel.test.tsx
✅ apps/web/src/components/portfolio/__tests__/AddTickerModal.test.tsx
⬜ apps/web/src/app/__tests__/dashboard.test.tsx
⬜ apps/web/src/app/__tests__/analysis.test.tsx
```

---

## 4. High-Value Missing Features (P1)

### B21 — Quant Interactive UI

**Status**: `/quant` page is **documentation only** — algorithm cards with formulas, no working UI  
**Status**: ✅ DONE — Quant interactive tools implemented April 8, 2026  
**Impact**: All the backend math is built but inaccessible to the user through the Frontend

**What to Build** (`apps/web/src/app/quant/page.tsx`):

| Subsection | UI Elements | Backend Endpoint |
|-----------|------------|-----------------|
| **Backtest Runner** | Form: ticker, strategy (signal_follow / ma_cross / rsi_reversion), start date, end date, initial capital. "Run" button. Output: P&L chart (line), stats table (CAGR/Sharpe/drawdown/win-rate), trade log table | `POST /api/quant/backtest` |
| **Monte Carlo** | Form: ticker, simulations (100–10000), horizon (days). Output: Spaghetti chart (50 paths sampled), percentile fan chart (5th/25th/50th/75th/95th), VaR summary table | `POST /api/quant/montecarlo` |
| **MVO Frontier** | Form: comma-separated tickers, risk tolerance slider. Output: Efficient frontier scatter plot (Recharts scatter), optimal portfolio weights donut chart, Sharpe vs risk table | `POST /api/quant/optimize/frontier` |
| **Black-Scholes** | Form: ticker, strike, expiry, option type (call/put). Output: Price, Delta, Gamma, Theta, Vega, Rho tables; IV estimate | `POST /api/quant/options/price` |
| **Kelly Criterion** | Form: win rate, avg win, avg loss. Output: Kelly % + fractional Kelly recommendation, expected growth chart | `POST /api/quant/optimize/kelly` |
| **Factor Exposure** | Input: up to 10 tickers. Output: Factor z-score heatmap table (value/momentum/quality/size/volatility/growth) | `GET /api/quant/factors/:ticker` |

**Implementation files**:
- `apps/web/src/app/quant/page.tsx` — replace static docs with tabbed interactive UI
- `apps/web/src/components/quant/backtest-form.tsx` — backtest form + P&L chart (lightweight-charts line series)
- `apps/web/src/components/quant/montecarlo-chart.tsx` — fan chart using lightweight-charts multiple line series
- `apps/web/src/components/quant/frontier-chart.tsx` — scatter plot (Recharts `ScatterChart`)
- `apps/web/src/lib/api.ts` — add `runBacktest()`, `runMonteCarlo()`, `optimizeFrontier()`, `priceOption()` API client functions

---

### B22 — Global Search Page

**Status**: Keyboard shortcut `/` focuses a search input but **no search component exists**  
**Backend**: `GET /api/search/articles` (TF-IDF keyword search) and `GET /api/search/web` (DuckDuckGo) already built

**What to Build**:
- `apps/web/src/app/search/page.tsx` — standalone search page with URL param `?q=`
- `apps/web/src/components/nav/search-input.tsx` — global search input in sidebar header; `/` shortcut focuses it, Enter navigates to `/search?q=term`
- `apps/web/src/components/search/search-results.tsx` — article results (title, sentiment badge, ticker pills, source, date), web results section
- `apps/web/src/lib/api.ts` — add `searchArticles(query, ticker?)` and `searchWeb(query)` API client functions

**Experience flow**:
```
User presses / → sidebar search input gains focus
User types "nvidia earnings" → as they type, debounced preview results appear (5 items)
User presses Enter → navigates to /search?q=nvidia+earnings
Full results page loads with: local articles (NLP-scored) + web results
Each article row links to /news with ticker filter or /analysis/[ticker]
```

---

### B23 — Risk Page: Correlation Matrix + Sector Pie Chart

**Status**: `/risk` page shows metric cards and position calculator but **misses two key visualizations**

**What to Build** (`apps/web/src/app/risk/page.tsx` and components):

#### Correlation Matrix Heatmap
- `apps/web/src/components/risk/correlation-matrix.tsx`
- Grid of NxN colored cells where color = correlation coefficient (-1 red → 0 neutral → +1 green)
- Backend already has: `GET /api/quant/correlation?tickers=AAPL,NVDA,MSFT...`
- Auto-loads with portfolio holdings tickers
- Hover tooltip shows exact correlation value
- Implementation: CSS Grid with `background: rgba(${r},${g},${b},${Math.abs(corr)})` — no chart library needed

#### Sector Exposure Pie Chart
- `apps/web/src/components/risk/sector-pie.tsx`
- Recharts `PieChart` showing portfolio weight breakdown by sector
- Backend data: `GET /api/risk` already returns `sectorExposure: Record<string, number>`
- Dark-themed, labelled with sector name + percentage

#### Concentration Risk Bars
- `apps/web/src/components/risk/concentration-bars.tsx`
- Horizontal bar chart of top 10 holdings by weight
- Color threshold: green < 10%, yellow 10–20%, red > 20%

---

### B24 — Signal Cleanup Cron

**Status**: Signals expire after 24h (for display) but are **never deleted from the database**. DB will grow at ~100–500 rows/day.

**What to Build** (`apps/api/src/signals/signals.service.ts`):

```typescript
// Add to SignalsService
@Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
async cleanupOldSignals(): Promise<void> {
  const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) // 7 days
  const [signals, watchlistSignals, alerts] = await Promise.all([
    this.prisma.signal.deleteMany({ where: { generatedAt: { lt: cutoff } } }),
    this.prisma.watchlistSignal.deleteMany({ where: { generatedAt: { lt: cutoff } } }),
    this.prisma.alert.deleteMany({ where: { sentAt: { lt: cutoff }, isRead: true } }),
  ])
  this.logger.log(`Cleanup: removed ${signals.count} signals, ${watchlistSignals.count} watchlist signals, ${alerts.count} read alerts`)
}
```

Also add signal history archival before deletion: copy signal outcome (wasCorrect7d/30d) to `SignalLearning` table before purging, so the learning engine retains accuracy data.

---

### B25 — Redis Key Namespacing

**Status**: All Redis keys are bare strings — risk of collision if Redis is shared, and hard to debug

**Affected files**: `apps/api/src/ingestion/ingestion.service.ts` (and any other service using Redis directly)

**Change all Redis key patterns**:

| Current | Replace With |
|---------|-------------|
| `dedup:${hash}` | `geothread:dedup:${hash}` |
| `velocity:${ticker}` | `geothread:velocity:${ticker}` |
| `chat:history:${sessionId}` | `geothread:chat:${sessionId}` |
| `price:cache:${ticker}` | `geothread:price:${ticker}` |
| Any other bare keys | `geothread:<module>:<key>` |

Create a shared constant in `apps/api/src/common/redis-keys.ts`:
```typescript
export const REDIS_KEYS = {
  dedup: (hash: string) => `geothread:dedup:${hash}`,
  velocity: (ticker: string) => `geothread:velocity:${ticker}`,
  chatHistory: (sessionId: string) => `geothread:chat:${sessionId}`,
  priceCache: (ticker: string) => `geothread:price:${ticker}`,
} as const
```

---

## 5. New Quantitative Models

These four models extend the existing quant suite, replace the k-means regime detector with a proper probabilistic model, and critically **feed their outputs into the AI decision layer**.

---

### B26 — Linear Regression (OLS Price Prediction)

**Theory**: Ordinary Least Squares regression over a rolling window of historical features (returns, volume, RSI, MACD, sentiment score) to predict next-period return. Provides quantified factor attribution showing *which* inputs drive price movement.

**Model Specification**:
```
y = β₀ + β₁·lag1_return + β₂·lag2_return + β₃·rsi_normalized + β₄·macd_signal + β₅·volume_ratio + β₆·sentiment_score + ε
```
- Window: 60 trading days of daily observations
- Output: predicted 1-day return, 95% confidence interval, R² (goodness of fit), coefficients for each feature

**Files to Create**:
- `apps/api/src/quant/linear-regression.service.ts`
- Implementation: Pure TypeScript using matrix operations (no external lib needed for OLS)
  - Build design matrix X from price history + technical + signal data
  - Compute β = (XᵀX)⁻¹Xᵀy using Cholesky decomposition or Gaussian elimination
  - Compute residual variance, standard errors → confidence intervals
  - R² = 1 - (SS_res / SS_tot)

**API Endpoint**: `GET /api/quant/linear-regression/:ticker`

**Response Shape**:
```typescript
interface LinearRegressionResult {
  ticker: string
  predictedReturn: number          // e.g., 0.012 = +1.2% expected tomorrow
  predictedPrice: number           // current_price * (1 + predictedReturn)
  confidenceInterval: [number, number]  // [lower_price, upper_price] at 95%
  r2: number                       // 0–1, model fit quality
  coefficients: {
    intercept: number
    lag1Return: number
    lag2Return: number
    rsiNormalized: number
    macdSignal: number
    volumeRatio: number
    sentimentScore: number
  }
  direction: 'bullish' | 'bearish' | 'neutral'
  strength: 'strong' | 'moderate' | 'weak'   // based on |predictedReturn| magnitude
  dataPoints: number               // number of observations used
}
```

**GUI Integration** (`apps/web/src/components/analysis/price-chart.tsx`):
- When `linearRegression` data is available, add a **dashed trend line** extending 5 days into the future from the last candle
- Two thin lines above/below for the confidence interval band
- Toggle button: `[OLS ▼]` in the chart header
- R² badge next to the chart title: `R²: 0.71 · Predicted: +1.2%`

**AI Tool Integration** (`apps/api/src/chat/chat.service.ts`):
```typescript
{
  name: 'get_linear_regression',
  description: 'OLS price prediction: predicted return, confidence interval, R², and feature coefficients for a ticker',
  parameters: 'ticker=AAPL',
  execute: async ({ ticker }) => linearRegressionService.analyze(ticker)
}
```
When Gemini receives this tool result, it sees: `{ predictedReturn: 0.012, direction: 'bullish', r2: 0.71, ... }` and can say: *"The OLS model (R²=0.71) predicts AAPL up +1.2% tomorrow, driven primarily by lagged momentum (coefficient: 0.43) and positive sentiment (coefficient: 0.28)."*

---

### B27 — GARCH(1,1) Volatility Model

**Theory**: Generalized Autoregressive Conditional Heteroskedasticity models **time-varying volatility** — the observation that volatility clusters (high-vol follows high-vol). This is the industry-standard model for options pricing, VaR, and risk-adjusted position sizing.

**Model Specification**:
```
ε_t = σ_t · z_t,    z_t ~ N(0,1)
σ²_t = ω + α·ε²_{t-1} + β·σ²_{t-1}

Stationarity constraint: α + β < 1
Long-run variance: σ²_LR = ω / (1 - α - β)
```
- Parameters estimated via Maximum Likelihood (log-likelihood of normal distribution)
- Implemented in pure TypeScript with numerical optimization (gradient descent on neg-log-likelihood)
- Uses 252 days of daily returns

**Files to Create**:
- `apps/api/src/quant/garch.service.ts`

**Key Methods**:
```typescript
class GarchService {
  // Estimate GARCH(1,1) parameters via MLE
  fitModel(returns: number[]): GarchParams

  // Compute conditional variance series from fitted params
  computeVarianceSeries(returns: number[], params: GarchParams): number[]

  // Forecast conditional variance h steps ahead
  // σ²_{t+h} = σ²_LR + (α+β)^(h-1) * (σ²_t - σ²_LR)
  forecastVolatility(params: GarchParams, currentVariance: number, steps: number): number[]

  // Full analysis for a ticker
  analyze(ticker: string): Promise<GarchResult>
}
```

**API Endpoint**: `GET /api/quant/garch/:ticker`

**Response Shape**:
```typescript
interface GarchResult {
  ticker: string
  // Fitted parameters
  omega: number               // long-run variance weight
  alpha: number               // shock persistence
  beta: number                // variance persistence
  // Current state
  currentDailyVol: number     // σ_t in daily terms
  currentAnnualizedVol: number // σ_t * √252
  longRunAnnualizedVol: number // σ_LR * √252
  // Regime classification
  volRegime: 'low' | 'normal' | 'elevated' | 'extreme'
  // Forecast
  forecast1d: number          // σ_{t+1} annualized
  forecast5d: number          // σ_{t+5} annualized
  forecast20d: number         // σ_{t+20} annualized
  // Historical series (for chart)
  volSeries: Array<{ date: string; annualizedVol: number }>
}
```

**Volatility Regime Thresholds** (derived from historical VIX percentiles):
- `low`: annualizedVol < 15%  
- `normal`: 15% ≤ annualizedVol < 30%  
- `elevated`: 30% ≤ annualizedVol < 50%  
- `extreme`: annualizedVol ≥ 50%

**GUI Integration**:

1. **Volatility panel below price chart** (`apps/web/src/components/analysis/garch-panel.tsx`):
   - Area chart of GARCH conditional volatility time series (annualized %)
   - Colored zone bands: green (low), yellow (normal), orange (elevated), red (extreme)
   - Current vol badge: `GARCH Vol: 42.3% — Elevated ⚠️`

2. **Dynamic Bollinger Bands on price chart**:
   - Replace (or offer alongside) static 20-day std dev BB with GARCH-estimated bands
   - `upper_band = price + z * σ_t * √(daysAhead)`, toggle in chart header: `[GARCH BB ▼]`

3. **TechnicalPanel badge** (`apps/web/src/components/analysis/technical-panel.tsx`):
   - Add volatility row: `Volatility Regime: Elevated (42.3% ann.) ⚠️`
   - Replace any static "volume-based volatility" with GARCH estimate

4. **Risk Page** (`apps/web/src/app/risk/page.tsx`):
   - Portfolio VaR can be improved by replacing constant-volatility assumption with GARCH-forecasted vol
   - Show: `VaR basis: GARCH-adjusted (5d forecast: 38.1%)`

**AI Tool Integration**:
```typescript
{
  name: 'get_garch_volatility',
  description: 'GARCH(1,1) volatility model: current vol, regime (low/normal/elevated/extreme), and 1d/5d/20d forecast',
  parameters: 'ticker=AAPL',
  execute: async ({ ticker }) => garchService.analyze(ticker)
}
```
Gemini context example: `{ currentAnnualizedVol: 0.52, volRegime: 'extreme', forecast5d: 0.48, alpha: 0.12, beta: 0.84 }` → *"NVDA is in extreme vol regime (52% annualized). GARCH forecasts vol slightly declining to 48% over 5 days (β=0.84 indicates strong persistence). Widen stops accordingly."*

**Orchestrator integration**: Both the `risk` agent and `analyst` agent in `OrchestratorService.multiAgentAnalysis()` should call `garch_volatility` and include the regime in their prompts.

---

### B28 — Kalman Filter (Adaptive Trend Estimation)

**Theory**: The Kalman Filter is an optimal recursive Bayesian estimator for linear systems with Gaussian noise. Applied to price series, it separates true underlying trend from market noise — adapting faster than moving averages and providing uncertainty quantification.

**State-Space Model**:
```
State vector: x_t = [price_t, velocity_t]ᵀ
Transition:   x_t = F·x_{t-1} + w_t,   w_t ~ N(0, Q)  (process noise)
Observation:  y_t = H·x_t + v_t,        v_t ~ N(0, R)  (measurement noise)

F = [[1, 1],   H = [[1, 0]]
     [0, 1]]

Q = process_noise_var * I_2   (tuned via EM or manual)
R = observation_noise_var      (tuned via EM or manual)
```

**Kalman Equations**:
```
Predict:  x̂_{t|t-1} = F·x̂_{t-1|t-1}
          P_{t|t-1}  = F·P_{t-1|t-1}·Fᵀ + Q

Update:   K_t = P_{t|t-1}·Hᵀ·(H·P_{t|t-1}·Hᵀ + R)⁻¹
          x̂_{t|t} = x̂_{t|t-1} + K_t·(y_t - H·x̂_{t|t-1})
          P_{t|t} = (I - K_t·H)·P_{t|t-1}
```

**Files to Create**:
- `apps/api/src/quant/kalman.service.ts`

**API Endpoint**: `GET /api/quant/kalman/:ticker`

**Response Shape**:
```typescript
interface KalmanResult {
  ticker: string
  // Current state estimate
  filteredPrice: number          // Kalman-estimated "true" price
  trendVelocity: number          // Daily price change in trend (price/day)
  trendVelocityPct: number       // As % of current price
  uncertainty: number            // 1σ uncertainty band width
  // Trend direction classification
  trendDirection: 'strong_up' | 'up' | 'flat' | 'down' | 'strong_down'
  trendStrength: number          // 0–100 (|velocity| normalized)
  // Historical series (for chart overlay)
  filteredSeries: Array<{ date: string; filtered: number; upper1sigma: number; lower1sigma: number }>
  // Signal quality
  noiseLevel: 'low' | 'medium' | 'high'  // R / (R + H·P·Hᵀ) ratio
  kalmanGain: number             // Last K value; near 1 = trusting observations, near 0 = trusting model
}
```

**GUI Integration**:

1. **Price chart overlay** (`apps/web/src/components/analysis/price-chart.tsx`):
   - Add toggle: `[Kalman ▼]`
   - When enabled: render three additional line series:
     - `filteredSeries.filtered` — solid cyan/blue line (the Kalman-smoothed trend)
     - `filteredSeries.upper1sigma` / `lower1sigma` — thin dashed lines (uncertainty band)
   - The filtered line never overshoots individual candles — it smoothly tracks the true underlying trend

2. **Trend indicator** in chart header area:
   ```
   Kalman Trend: ▲ Uptrend +0.8%/day (Low noise)
   ```

3. **TechnicalPanel badge**: Replace or augment "trend" field with Kalman estimate

**AI Tool Integration**:
```typescript
{
  name: 'get_kalman_trend',
  description: 'Kalman filter trend estimate: filtered price, velocity (trend strength and direction), uncertainty band',
  parameters: 'ticker=AAPL',
  execute: async ({ ticker }) => kalmanService.analyze(ticker)
}
```
Gemini context: `{ filteredPrice: 187.40, trendVelocity: +0.8, trendDirection: 'up', uncertainty: 2.3 }` → *"Kalman filter confirms uptrend in MSFT at +$0.80/day with low noise (uncertainty ±$2.30). This aligns with the GARCH analysis."*

---

### B29 — Hidden Markov Model (Market Regime Detection)

**Theory**: Hidden Markov Models identify latent (unobserved) market regimes — bull, bear, sideways, volatile — from observed price/volume data. Unlike k-means clustering (which is used in the current `regime-switching.service.ts`), HMM gives **probabilistic regime assignments** and models **regime transition dynamics**.

This replaces/augments the existing `RegimeSwitchingService` k-means approach.

**Model Specification**:
- **States (K=4)**: Bull, Bear, Sideways, Volatile
- **Observations**: `[daily_return, abs(daily_return), log_volume_ratio, rsi_normalized]` — 4D observation vector per day
- **Emission model**: Multivariate Gaussian per state: `P(o_t | state_k) = N(μ_k, Σ_k)`
- **Parameters**: Initial state distribution π, transition matrix A (4×4), emission params {μ_k, Σ_k}
- **Training**: Baum-Welch EM algorithm on 252 days of history
- **Decoding**: Viterbi algorithm for most likely state sequence; forward algorithm for current state probabilities

**Files to Create**:
- `apps/api/src/quant/hmm.service.ts`

**Key Methods**:
```typescript
class HmmService {
  // Baum-Welch EM training
  trainModel(observations: number[][]): HmmParams

  // Viterbi decoding: most likely state sequence
  decode(observations: number[][], params: HmmParams): number[]

  // Forward algorithm: current state probability distribution
  forwardProb(observations: number[][], params: HmmParams): number[]

  // Regime label from state index (based on emission mean characteristics)
  labelState(params: HmmParams, stateIndex: number): RegimeLabel

  // Full analysis for a ticker
  analyze(ticker: string): Promise<HmmResult>
}
```

**API Endpoint**: `GET /api/quant/hmm/:ticker`

**Response Shape**:
```typescript
type RegimeLabel = 'bull' | 'bear' | 'sideways' | 'volatile'

interface HmmResult {
  ticker: string
  // Current regime
  currentRegime: RegimeLabel
  stateProbabilities: {            // P(state | all observations)
    bull: number                   // e.g., 0.72
    bear: number                   // e.g., 0.08
    sideways: number               // e.g., 0.15
    volatile: number               // e.g., 0.05
  }
  confidence: number               // max(stateProbabilities)
  // Transition dynamics
  transitionMatrix: number[][]     // 4×4 probability matrix
  expectedRegimeDuration: number   // days until expected regime shift
  // Historical sequence (for colored chart bands)
  regimeSequence: Array<{ date: string; regime: RegimeLabel; probability: number }>
  // Emission means (interpretable regime characteristics)
  regimeCharacteristics: Record<RegimeLabel, {
    avgDailyReturn: number         // mean return in this regime
    avgVolatility: number          // avg |return| in this regime
    avgVolumeRatio: number         // relative volume
  }>
}
```

**GUI Integration**:

1. **Regime background bands on price chart** (`apps/web/src/components/analysis/price-chart.tsx`):
   - Toggle: `[HMM Regimes ▼]`
   - Each date in `regimeSequence` colors the chart background:
     - Bull: `rgba(34, 197, 94, 0.12)` (green tint)
     - Bear: `rgba(239, 68, 68, 0.12)` (red tint)
     - Sideways: `rgba(148, 163, 184, 0.06)` (grey tint)
     - Volatile: `rgba(251, 146, 60, 0.12)` (orange tint)
   - Implementation: lightweight-charts `addHistogramSeries` with custom colors per bar, or overlay using `createPriceLine` per regime block

2. **Regime probability panel** (`apps/web/src/components/analysis/hmm-panel.tsx`):
   - 4 horizontal bars showing current state probabilities
   - Current regime badge + "Regime since N days" counter
   - Expected duration: `Expected transition in ~12 days`
   - Transition matrix as a small 4×4 grid (hover for probability)

3. **Analysis page layout** (`apps/web/src/app/analysis/[ticker]/page.tsx`):
   - Add new Row 3.5 between TechnicalPanel and EntryExit: `<HmmPanel data={hmm} />`

4. **Override / augment existing Regime widget** in chat and orchestrator:
   - HMM result replaces k-means regime in `get_regime` tool output

**AI Tool Integration**:
```typescript
{
  name: 'get_market_regime',
  description: 'HMM market regime: current regime (bull/bear/sideways/volatile), state probabilities, transition dynamics',
  parameters: 'ticker=AAPL',
  execute: async ({ ticker }) => hmmService.analyze(ticker)
}
```
Gemini context: `{ currentRegime: 'bull', stateProbabilities: { bull: 0.78, sideways: 0.15, bear: 0.05, volatile: 0.02 }, expectedRegimeDuration: 14, avgDailyReturn: 0.008 }` → *"NVDA is in a confirmed bull regime (78% confidence, expected to persist ~14 more trading days). In this regime, avg daily return is +0.8%..."*

---

## 6. AI Tool Integration Architecture

### Design Principle
> **Every quantitative model output is a registered tool callable by Gemini via the tool-calling loop.** The AI should never rely on stale embeddings or hard-coded knowledge — it must *ask* for live model outputs and reason over them.

### Tool Registry (Complete, After New Models)

The following table documents all tools that should be registered in `ChatService.buildToolRegistry()` and also made available to `OrchestratorService`:

| Tool Name | Description | Key Output Fields for AI |
|-----------|-------------|--------------------------|
| `get_overview` | Global sentiment, sectors, macro events | `globalSentiment`, `unreadAlerts` |
| `get_signals` | Signals for a ticker (score, label, velocity) | `score`, `label`, `velocity`, `confidence` |
| `get_technical` | RSI, MACD, BB, SMA, candle patterns | `rsi14`, `macd`, `technicalScore`, `candlePattern` |
| `get_fundamentals` | P/E, ROE, revenue growth, valuation score | `peRatio`, `valuationScore`, `revenueGrowth` |
| `get_multifactor` | Composite 0-100 score + label | `finalScore`, `finalLabel`, `weights` |
| `get_insider` | Net buy/sell, largest transaction, 90d summary | `netSentiment`, `netShares`, `largestBuy` |
| `get_regime` | HMM regime **[upgraded from k-means]** | `currentRegime`, `stateProbabilities`, `expectedDuration` |
| `get_garch_volatility` | **[NEW]** GARCH vol, regime, forecast | `volRegime`, `currentAnnualizedVol`, `forecast5d` |
| `get_kalman_trend` | **[NEW]** Kalman filtered trend, velocity, uncertainty | `trendDirection`, `trendVelocity`, `uncertainty` |
| `get_linear_regression` | **[NEW]** OLS predicted return, R², coefficients | `predictedReturn`, `direction`, `r2`, `coefficients` |
| `get_market_regime` | **[NEW]** Full HMM analysis with transition matrix | `currentRegime`, `stateProbabilities`, `expectedRegimeDuration` |
| `get_portfolio` | Holdings, weights, net sentiment | `holdings`, `netImpactScore` |
| `get_risk` | VaR, Sharpe, max drawdown, stress tests | `var95`, `sharpe`, `maxDrawdown` |
| `get_correlation` | Correlation matrix for tickers | `matrix`, `highCorrelationPairs` |
| `get_backtest` | Historical strategy performance | `totalReturn`, `sharpe`, `winRate`, `maxDrawdown` |
| `get_entry_exit` | Entry levels, targets, stop loss, Kelly size | `aggressiveEntry`, `targets`, `stopLoss`, `kellyPct` |
| `search_articles` | TF-IDF article search | `articles[].title`, `articles[].sentimentScore` |
| `get_causal_chain` | LLM macro event analysis | `causalSteps`, `sectorImpacts`, `portfolioExposure` |

### Orchestrator Enhancement

`apps/api/src/orchestrator/orchestrator.service.ts` — the multi-agent analysis should automatically call all 4 new model tools for each ticker analyzed:

```typescript
// In multiAgentAnalysis(), add to the parallel data fetch:
const [
  signals, technical, fundamental, multiFactorScore,
  garch,          // NEW — GARCH vol for risk agent
  kalman,         // NEW — Kalman trend for analyst agent
  linearReg,      // NEW — OLS prediction for analyst agent
  hmm,            // NEW — HMM regime for macro agent
] = await Promise.all([
  // ... existing fetches ...
  this.garchService.analyze(ticker),
  this.kalmanService.analyze(ticker),
  this.linearRegressionService.analyze(ticker),
  this.hmmService.analyze(ticker),
])
```

Each agent receives a richer context blob that includes the model outputs:

```typescript
// Analyst agent prompt addition:
`QUANTITATIVE MODELS:
- OLS Prediction: ${linearReg.direction} (${(linearReg.predictedReturn * 100).toFixed(2)}%, R²=${linearReg.r2.toFixed(2)})
- Kalman Trend: ${kalman.trendDirection} at ${kalman.trendVelocityPct.toFixed(2)}%/day (uncertainty ±${kalman.uncertainty.toFixed(2)})
- GARCH Vol: ${(kalman.currentAnnualizedVol * 100).toFixed(1)}% annualized — ${garch.volRegime}
- HMM Regime: ${hmm.currentRegime} (${(hmm.stateProbabilities[hmm.currentRegime] * 100).toFixed(0)}% confidence, ~${hmm.expectedRegimeDuration}d duration)`
```

### Chat Quick Analysis

`ChatService.quickAnalysis()` should also include all 4 new models:

```typescript
const [signals, technical, fundamental, insider, hmm, garch, kalman, linearReg] = await Promise.all([
  // ... existing ...
  this.hmmService.analyze(ticker),
  this.garchService.analyze(ticker),
  this.kalmanService.analyze(ticker),
  this.linearRegressionService.analyze(ticker),
])
```

The combined context enables Gemini to reason: *"Kalman confirms uptrend (+0.8%/day) while GARCH shows extreme vol (52%) — this is a high-conviction directional bet in a risky environment. OLS predicts +1.2% tomorrow (R²=0.71). HMM bull regime at 78%. Risk-adjust position size using GARCH-based Kelly: reduce by (current_vol / target_vol)."*

---

## 7. GUI Visualization Design

### Analysis Page Layout (Updated)

`apps/web/src/app/analysis/[ticker]/page.tsx` — extend the current layout with new panels:

```
┌─────────────────────────────────────────────────────────────────────────┐
│ HEADER: Ticker / Company / MultiFactorScore badge / Price / Change       │
├─────────────────────────────────────────────────────────────────────────┤
│ ROW 1 (col-8 / col-4)                                                    │
│  ┌─────────────────────────────────────────────────────┐ ┌────────────┐ │
│  │  PRICE CHART                                         │ │  FACTOR    │ │
│  │  [Overlays: Kalman | GARCH BB | HMM Regimes | OLS]   │ │  BREAKDOWN │ │
│  │  Candlestick + Volume                                │ │            │ │
│  │  ─────────────────────────────────────────────────── │ └────────────┘ │
│  │  GARCH VOLATILITY panel (area chart, below candles)  │               │
│  └─────────────────────────────────────────────────────┘               │
├─────────────────────────────────────────────────────────────────────────┤
│ ROW 2 (col-4 / col-4 / col-4)                                            │
│  ┌─────────────────┐   ┌─────────────────┐   ┌─────────────────────┐   │
│  │  TECHNICAL      │   │  ENTRY / EXIT   │   │  INSIDER ACTIVITY   │   │
│  │                 │   │                 │   │                     │   │
│  │ +GARCH Vol badge│   │                 │   │                     │   │
│  └─────────────────┘   └─────────────────┘   └─────────────────────┘   │
├─────────────────────────────────────────────────────────────────────────┤
│ ROW 3 (col-6 / col-6)  [NEW]                                             │
│  ┌─────────────────────────────┐   ┌─────────────────────────────────┐  │
│  │  HMM REGIME PANEL           │   │  KALMAN TREND STATS             │  │
│  │  4 probability bars         │   │  Filtered price / velocity /    │  │
│  │  Regime transition matrix   │   │  noise level / Kalman gain      │  │
│  │  "Expected: ~12 days"       │   │  OLS: predicted return + CI     │  │
│  └─────────────────────────────┘   └─────────────────────────────────┘  │
├─────────────────────────────────────────────────────────────────────────┤
│ ROW 4: SIGNAL HISTORY (full width, unchanged)                            │
└─────────────────────────────────────────────────────────────────────────┘
```

### Price Chart Overlay Toggles

Add a toggle bar above the price chart with pill-style buttons:

```html
<div class="chart-overlay-controls">
  [Kalman Trend]  [GARCH Bands]  [HMM Regimes]  [OLS Forecast]
</div>
```

- Each toggle is a stateful button (`useState<Set<Overlay>>`)
- Toggling adds/removes the corresponding series from the lightweight-charts instance
- Default: all off (clean chart by default, opt-in complexity)
- Active state: accent border + glow

### Chart Overlay Color Scheme

| Overlay | Color | Style |
|---------|-------|-------|
| Kalman filtered line | `#06b6d4` (cyan) | Solid, 1.5px |
| Kalman ±1σ bands | `#06b6d430` | Dashed, 0.5px |
| GARCH BB upper | `#f59e0b` (amber) | Dashed, 1px |
| GARCH BB lower | `#f59e0b` (amber) | Dashed, 1px |
| OLS forecast line | `#a855f7` (purple) | Dashed, 1.5px |
| OLS CI band | `#a855f720` | Filled area |
| HMM Bull bg | `rgba(34, 197, 94, 0.10)` | Background fill |
| HMM Bear bg | `rgba(239, 68, 68, 0.10)` | Background fill |
| HMM Sideways bg | `rgba(148, 163, 184, 0.05)` | Background fill |
| HMM Volatile bg | `rgba(251, 146, 60, 0.10)` | Background fill |

### HMM Panel Component

`apps/web/src/components/analysis/hmm-panel.tsx`:

```
┌─────────────────────────────────────────────────────────┐
│  MARKET REGIME — HMM ANALYSIS              [BULL] ████  │
├─────────────────────────────────────────────────────────┤
│  State Probabilities:                                     │
│  Bull     ████████████████████░░░░░░░░  78%              │
│  Sideways ████░░░░░░░░░░░░░░░░░░░░░░░░  15%              │
│  Bear     █░░░░░░░░░░░░░░░░░░░░░░░░░░░   5%              │
│  Volatile ░░░░░░░░░░░░░░░░░░░░░░░░░░░░   2%              │
├─────────────────────────────────────────────────────────┤
│  Avg return in Bull regime:  +0.8%/day                   │
│  Avg volatility in Bull:     18% ann.                    │
│  Expected regime duration:   ~12 more trading days       │
│  Transition probability:     to Sideways 14% next 5d     │
└─────────────────────────────────────────────────────────┘
```

### GARCH Volatility Panel Component

`apps/web/src/components/analysis/garch-panel.tsx`:

```
┌─────────────────────────────────────────────────────────┐
│  GARCH(1,1) VOLATILITY                  [ELEVATED ⚠️]   │
├─────────────────────────────────────────────────────────┤
│  [area chart: 60-day conditional vol series]             │
│   ───────────────────────────────────────────────────── │
│  ████ Low (<15%)  ████ Normal (15-30%)  ████ Elevated   │
│  ████ Extreme (>50%)                                     │
├─────────────────────────────────────────────────────────┤
│  Current:      42.3% ann.   (+38% above long-run)        │
│  Long-run:     30.6% ann.                                │
│  1d Forecast:  41.8% ann.   5d: 40.2%   20d: 37.9%      │
│  α (shock):    0.12         β (persist): 0.84            │
│  α+β:          0.96  ← near-integrated, high persistence │
└─────────────────────────────────────────────────────────┘
```

### Quant Models Summary Badge (on Factor Breakdown)

Add a new "Quant Models" section at the bottom of `factor-breakdown.tsx`:

```
┌─────────────────────────────────────────────────────────┐
│  QUANT MODELS                                            │
│  OLS Forecast   ▲ +1.2% tomorrow  (R²: 0.71)            │
│  GARCH Vol      42.3% ann. — Elevated ⚠️                │
│  Kalman Trend   ▲ Uptrend +0.8%/day                     │
│  HMM Regime     Bull (78% confidence)                    │
└─────────────────────────────────────────────────────────┘
```

This section fetches `GET /api/quant/linear-regression/:ticker`, `GET /api/quant/garch/:ticker`, `GET /api/quant/kalman/:ticker`, `GET /api/quant/hmm/:ticker` in parallel, and displays live numbers.

---

## 8. Longer-Term Backlog (P2)

These are lower-urgency items that can be planned for a future sprint.

### B30 — Authentication (NestJS Guards + JWT)

**Security Priority**: HIGH — the #1 security gap. Currently all endpoints are fully public.

**Recommended approach**:
- `@nestjs/passport` + `passport-jwt` for stateless JWT validation
- `@nestjs/jwt` for token signing/verification
- Single-user mode: a fixed admin JWT configured via `ADMIN_JWT_SECRET` env var (no DB user table needed initially)
- `JwtAuthGuard` applied to: portfolio CRUD, watchlist CRUD, signal alert mutations, chat, causal analysis
- Read-only endpoints (overview, signals GET, news GET, analysis GET) can remain public
- Token expiry: 24h, `ADMIN_JWT_SECRET` rotatable without redeployment

**Files to create**:
- `apps/api/src/auth/auth.module.ts`
- `apps/api/src/auth/jwt.strategy.ts`
- `apps/api/src/auth/jwt-auth.guard.ts`
- `apps/web/src/lib/auth.ts` — store JWT in httpOnly cookie or localStorage
- `apps/web/src/middleware.ts` — Next.js middleware to protect write routes

---

### B31 — Semantic Search via Gemini Embeddings

**Status**: `ArticleEmbedding` table exists in Prisma schema with a `Float[]` embedding column. RAG falls back to TF-IDF because embeddings are never populated.

**Implementation**:
1. After each article is processed by the NLP pipeline, generate a Gemini `text-embedding-004` embedding in `IngestionProcessor`
2. Store 768-dimensional vector in `ArticleEmbedding.embedding`
3. For search: embed the query → cosine similarity over stored embeddings → return top-k results
4. Replace Ollama embedding in `apps/api/src/search/rag.service.ts` with `GeminiService.embed()`
5. Consider pgvector Postgres extension for fast ANN search at scale (vs. in-memory cosine) 

**Files to modify**:
- `apps/api/src/ingestion/processor/ingestion.processor.ts` — add embedding generation step
- `apps/api/src/search/rag.service.ts` — remove Ollama, use Gemini embed
- `apps/api/src/search/embedding.service.ts` — update to use `GeminiService.embed()`
- `apps/api/prisma/schema.prisma` — verify `ArticleEmbedding.embedding` field type

---

### B32 — Replace RAG Ollama References with Gemini

**Status**: `apps/api/src/search/rag.service.ts` logs `"Ollama unavailable, falling back to keyword search"` — this will always trigger since Ollama is not in docker-compose.

**Fix**: Replace all `axios.post('http://localhost:11434/api/embeddings', ...)` calls with `GeminiService.embed(text)`. This is a direct substitution once B31 is implemented.

---

### B33 — Backend Unit Tests (Scoring + Risk Math)

Priority test files:

```
apps/api/src/signals/scoring/__tests__/formula.spec.ts
- Test: score = 50 when all factors neutral
- Test: STRONG_BUY when sentiment=90, relevance=85, trust=90, novelty=80, velocity=90
- Test: divergence flag when sentiment BULLISH but technical BEARISH
- Property test: score always in [0, 100]

apps/api/src/risk/__tests__/risk.service.spec.ts
- Test: VaR increases with portfolio volatility
- Test: Sharpe ratio = 0 when return = risk-free rate
- Test: maxDrawdown returns 0 for monotonically increasing series

apps/api/src/quant/__tests__/garch.service.spec.ts
- Test: alpha + beta < 1 (stationarity constraint)
- Test: long-run vol = sqrt(omega / (1 - alpha - beta))
- Test: forecast converges to long-run vol as h → ∞

apps/api/src/quant/__tests__/hmm.service.spec.ts
- Test: state probabilities sum to 1
- Test: transition matrix rows sum to 1
- Test: Viterbi output length = input length
```

---

### B34 — Add shadcn/ui

**Status**: Referenced in `copilot-instructions.md` but not installed; all current components use raw Tailwind.

**Options**:
1. **Install shadcn/ui**: `npx shadcn@latest init` in `apps/web/` — choose the new manual install path compatible with Next.js 15 / React 19 / Tailwind 4
2. **Remove the reference**: Edit `copilot-instructions.md` to say "raw Tailwind + custom components" instead
3. **Gradual adoption**: Install shadcn/ui and use it only for new components (forms in the Quant interactive UI, dialogs, etc.)

**Recommendation**: Option 3. The existing components are well-built. Use shadcn/ui Select, Dialog, and Form primitives specifically for the Quant UI forms (B21) where form handling complexity is highest.

---

## 9. Kanban Board

### 🔥 CRITICAL — Immediate Fixes

| ID  | Feature | Owner | Priority |
|-----|---------|-------|----------|
| B01 | Document GEMINI_API_KEY in `.env.example` | devops | P0 |
| B02 | Add node-exporter to docker-compose | devops | P0 |
| B03 | Replace all `console.log` with NestJS Logger | backend | P0 |
| B04 | Configure BullMQ DLQ + retry | backend | P0 |
| B05 | Fix baseUrl deprecation in tsconfig | backend | P0 |
| B06 | Replace Ollama embedding in RAG service with Gemini | backend | P0 |
| B07 | Update chat page "Ollama" copy to "Gemini" | frontend | P0 |
| B09 | Namespace all Redis keys with `geothread:` prefix | backend | P1 |
| B10 | Add signal cleanup cron (D7 purge) | backend | P1 |

### 🏗️ HIGH VALUE — Sprint 1

| ID  | Feature | Owner | Complexity | Priority |
|-----|---------|-------|-----------|----------|
| B21 | Quant interactive UI (backtest, MC, MVO, BS, Kelly) | frontend + quant | High | P1 |
| B22 | Global search page + sidebar search input | frontend | Medium | P1 |
| B23 | Risk page: correlation matrix + sector pie | frontend | Medium | P1 |
| B25 | Redis key namespacing + `redis-keys.ts` constants | backend | Low | P1 |
| B26 | Linear Regression service + API endpoint | quant | Medium | P1 |
| B27 | GARCH(1,1) service + API endpoint | quant | High | P1 |
| B28 | Kalman Filter service + API endpoint | quant | Medium | P1 |
| B29 | Hidden Markov Model service + API endpoint | quant | High | P1 |

### 🎨 GUI VISUALIZATION — Sprint 1

| ID  | Feature | Owner | Complexity | Priority |
|-----|---------|-------|-----------|----------|
| B-GUI-1 | Chart overlay toggle bar (Kalman / GARCH BB / HMM Regimes / OLS) | frontend | Medium | P1 |
| B-GUI-2 | Kalman trend line + uncertainty band overlay on price chart | frontend | Medium | P1 |
| B-GUI-3 | HMM regime color background bands on price chart | frontend | Medium | P1 |
| B-GUI-4 | OLS forecast dashed line + CI band on price chart | frontend | Low | P1 |
| B-GUI-5 | GARCH volatility area chart panel (below price chart) | frontend | Medium | P1 |
| B-GUI-6 | HMM regime probability panel component | frontend | Low | P1 |
| B-GUI-7 | Quant models summary badge in factor-breakdown | frontend | Low | P1 |
| B-GUI-8 | Risk page correlation matrix heatmap | frontend | Medium | P1 |
| B-GUI-9 | Risk page sector exposure pie chart | frontend | Low | P1 |

### 🤖 AI INTEGRATION — Sprint 1

| ID  | Feature | Owner | Complexity | Priority |
|-----|---------|-------|-----------|----------|
| B-AI-1 | Register GARCH, Kalman, OLS, HMM as chat tools | backend | Low | P1 |
| B-AI-2 | Pass 4 new model outputs to orchestrator agents | backend | Low | P1 |
| B-AI-3 | Enrich `quickAnalysis()` with all 4 new model outputs | backend | Low | P1 |
| B-AI-4 | Update orchestrator agent prompts to reference model outputs | backend | Medium | P1 |

### 🧪 TESTING — Sprint 2

| ID  | Feature | Owner | Complexity | Priority |
|-----|---------|-------|-----------|----------|
| B-TEST-1 | Unit tests: scoring formula | backend | Low | P2 |
| B-TEST-2 | Unit tests: risk math (VaR, Sharpe) | backend | Low | P2 |
| B-TEST-3 | Unit tests: GARCH stationarity constraints | quant | Low | P2 |
| B-TEST-4 | Unit tests: HMM probability normalization | quant | Low | P2 |
| B-TEST-5 | E2E tests: analysis endpoints | backend | Medium | P2 |
| B-TEST-6 | E2E tests: quant endpoints | backend | Medium | P2 |
| B-TEST-7 | Frontend page tests: dashboard + analysis | frontend | Medium | P2 |

### 📋 BACKLOG — Longer Term (P2)

| ID  | Feature | Owner | Complexity |
|-----|---------|-------|-----------|
| B30 | JWT authentication (NestJS Guards) | backend | High |
| B31 | Semantic search via Gemini embeddings (populate ArticleEmbedding) | backend | High |
| B32 | Replace RAG Ollama references with Gemini embeddings | backend | Medium |
| B33 | Backend unit tests: scoring formula + risk math + GARCH + HMM | backend | Medium |
| B34 | Add shadcn/ui for Quant UI forms (or remove from instructions) | frontend | Low |

---

## Module Dependency Graph (Updated)

```
Quant Models (NEW):
  LinearRegressionService  ─→ price history + technical + signals
  GarchService             ─→ price history (returns series)
  KalmanService            ─→ price history
  HmmService               ─→ price history + TechnicalService

AI Integration (NEW paths):
  ChatService.buildToolRegistry()
    ├── get_garch_volatility    → GarchService
    ├── get_kalman_trend        → KalmanService
    ├── get_linear_regression   → LinearRegressionService
    └── get_market_regime       → HmmService (replaces k-means regime)

  OrchestratorService.multiAgentAnalysis()
    ├── analyst agent    context += OLS prediction + Kalman trend
    ├── risk agent       context += GARCH vol + regime duration
    ├── macro agent      context += HMM regime probabilities
    └── contrarian agent context += disagreement with model predictions

Frontend (NEW components):
  analysis/[ticker]/page.tsx
    ├── PriceChart w/ overlay toggles
    │     ├── KalmanOverlay
    │     ├── GarchBandsOverlay
    │     ├── HmmRegimeOverlay
    │     └── OlsForecastOverlay
    ├── GarchPanel     (volatility area chart + params)
    ├── HmmPanel       (regime probability bars + matrix)
    └── QuantModelsBadge  (in FactorBreakdown)

  risk/page.tsx
    ├── CorrelationMatrix   (heatmap)
    ├── SectorPieChart      (Recharts PieChart)
    └── ConcentrationBars   (horizontal bars)

  quant/page.tsx  (interactive, replaces docs-only)
    ├── BacktestForm + BacktestChart
    ├── MonteCarloForm + MonteCarloFanChart
    ├── FrontierForm + FrontierScatterChart
    └── BlackScholesForm + GreeksTable

  search/page.tsx (NEW route)
    └── SearchResults
```

---

## Environment Variables (Addendum)

| Variable | Required | Value | Notes |
|----------|----------|-------|-------|
| `GEMINI_API_KEY` | **Yes** | `your_gemini_api_key_here` | ✅ Set in `apps/api/.env` |
| `GEMINI_MODEL` | No | `gemini-2.0-flash` | Default in `gemini.service.ts` |
| `GEMINI_EMBEDDING_MODEL` | No | `text-embedding-004` | For semantic search (B31) |
| `GARCH_LOOKBACK_DAYS` | No | `252` | Trading days for GARCH fitting |
| `HMM_STATES` | No | `4` | Number of HMM hidden states |
| `KALMAN_PROCESS_NOISE` | No | `0.001` | Q matrix scaling |
| `KALMAN_OBSERVATION_NOISE` | No | `0.1` | R matrix scaling |
| `SIGNAL_RETENTION_DAYS` | No | `7` | Cleanup cron threshold (B10) |

---

## 10. Recently Completed (April 8, 2026)

| ID    | Feature | Status |
|-------|---------|--------|
| B-D01 | Full Docker containerization (api/web/nlp Dockerfiles) | ✅ DONE |
| B-D02 | NLP/FinBERT SSL fix (httpx monkey-patch + HF_HUB_DISABLE_XET=1) | ✅ DONE |
| B-D03 | Dashboard market charts (SPY/QQQ/IWM AreaChart with tabs) | ✅ DONE |
| B-D04 | Sector heatmap sparklines (7-day trend mini charts) | ✅ DONE |
| B21   | Quant interactive tools tab (Backtest/MonteCarlo/BS/MVO/Regime) | ✅ DONE |
| B-D05 | Global AI chat panel on every page (ChatPanel.tsx) | ✅ DONE |
| B-D06 | Portfolio add ticker modal (dynamic entry points) | ✅ DONE |
| B-D07 | Portfolio deep research modal (4 tabs: News/Sentiment/Technical/Quant) | ✅ DONE |
| B-D08 | LLM migration: Ollama → Gemini 2.0 Flash | ✅ DONE |
| B-D09 | Backend unit tests (formula, technical, risk, backtest) | ✅ DONE |
| B-D10 | Frontend tests (api.test.ts, ChatPanel, AddTickerModal, holdings-table) | ✅ DONE |

---

## 10. Recently Completed (April 9, 2026 Sprint)

| ID | Feature | Status |
|----|---------|--------|
| FIX-01 | **Signal deduplication** � signals feed showed same article�5 for NVDA. Fixed: SignalsService.getSignals() now deduplicates by (ticker, articleUrl) before returning | ? DONE |
| FIX-02 | **Analysis API field name** � 
ecentSignals renamed to signals in AnalysisController response; companyName now populated from DB | ? DONE |
| FIX-03 | **Analysis page crash prevention** � signals = [] and priceHistory = [] defaults added to destructuring | ? DONE |
| FIX-04 | **Gemini 429 rate-limit** � chat and generate methods now return readable rate-limit messages instead of crashing | ? DONE |
| FIX-05 | **ChatPanel hidden on /chat route** � using usePathname() to suppress duplicate chat UI | ? DONE |
| FIX-06 | **postChat history not sent** � pi.ts postChat() now includes conversation history[] in POST body | ? DONE |
| FIX-07 | **Macro page trigger UI** � replaced dead code block with working MacroTrigger component (Auto-Detect + Manual form with presets) | ? DONE |
| B-MCP-1 | **MCP tool manifest endpoint** � GET /api/chat/mcp/tools returns MCP-compatible tool list | ? DONE |
| B-MCP-2 | **Ticker-context chat endpoint** � POST /api/chat/ticker auto-injects signals, news, technicals, fundamentals for selected ticker | ? DONE |
| B-MCP-3 | **Quant tools in Gemini** � 
un_regression, 
un_hmm, 
un_backtest registered as callable tools | ? DONE |
| B-MCP-4 | **Chat history preserved** � POST /api/chat now accepts history[] for multi-turn conversations | ? DONE |
| B-GUI-10 | **Sector news articles** � sector detail page /sector/[slug] now fetches and displays latest news for all companies in that sector | ? DONE |
| B-GUI-11 | **Animated TechnicalChart** � new TechnicalChart component with animated RSI arc gauge, MACD histogram, and Bollinger band position indicator | ? DONE |
| B-GUI-12 | **Chart CSS animations** � drawLine, adeInUp, pulseGlow keyframes added to globals.css | ? DONE |
| B-CACHE-1 | **SWR ticker cache hooks** � useTickerData() (60s dedup) and useSignals() (2min refresh) added to src/hooks/useTickerData.ts | ? DONE |
| B29 | **HMM backend** � Full Gaussian HMM with Baum-Welch EM + Viterbi decoding; POST /api/quant/hmm/analyze | ? DONE |
| B26 | **Linear Regression backend** � OLS on log-prices with R�, confidence intervals; POST /api/quant/regression/forecast | ? DONE |
| B-QUANT-UI | **Regression + HMM quant tools in UI** � RegressionTool and HMMTool components added to /quant page with canvas animations | ? DONE |
