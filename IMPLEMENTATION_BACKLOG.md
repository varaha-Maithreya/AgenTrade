# GeoThread — Implementation Backlog

> **Generated**: April 5, 2026 | **Last Updated**: April 10, 2026  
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
9. [Recently Completed](#9-recently-completed)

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

---

## 4. High-Value Missing Features (P1)

### B22 — Global Search Page

**Status**: Keyboard shortcut `/` focuses a search input but **no search component exists**  
**Backend**: `GET /api/search/articles` (TF-IDF keyword search) and `GET /api/search/web` (DuckDuckGo) already built

**What to Build**:
- `apps/web/src/app/search/page.tsx` — standalone search page with URL param `?q=`
- `apps/web/src/components/nav/search-input.tsx` — global search input in sidebar header; `/` shortcut focuses it, Enter navigates to `/search?q=term`
- `apps/web/src/components/search/search-results.tsx` — article results (title, sentiment badge, ticker pills, source, date), web results section
- `apps/web/src/lib/api.ts` — add `searchArticles(query, ticker?)` and `searchWeb(query)` API client functions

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

### B27 — GARCH(1,1) Volatility Model

**Theory**: Generalized Autoregressive Conditional Heteroskedasticity models **time-varying volatility** — the observation that volatility clusters (high-vol follows high-vol). This is the industry-standard model for options pricing, VaR, and risk-adjusted position sizing.

**Model Specification**:
```
ε_t = σ_t · z_t,    z_t ~ N(0,1)
σ²_t = ω + α·ε²_{t-1} + β·σ²_{t-1}

Stationarity constraint: α + β < 1
Long-run variance: σ²_LR = ω / (1 - α - β)
```

**API Endpoint**: `GET /api/quant/garch/:ticker`

---

### B28 — Kalman Filter (Adaptive Trend Estimation)

**Theory**: The Kalman Filter is an optimal recursive Bayesian estimator for linear systems with Gaussian noise. Applied to price series, it separates true underlying trend from market noise — adapting faster than moving averages and providing uncertainty quantification.

**API Endpoint**: `GET /api/quant/kalman/:ticker`

---

## 6. AI Tool Integration Architecture

### Design Principle
> **Every quantitative model output is a registered tool callable by Gemini via the tool-calling loop.** The AI should never rely on stale embeddings or hard-coded knowledge — it must *ask* for live model outputs and reason over them.

### Tool Registry (Complete, After New Models)

| Tool Name | Description | Key Output Fields for AI |
|-----------|-------------|--------------------------|
| `get_overview` | Global sentiment, sectors, macro events | `globalSentiment`, `unreadAlerts` |
| `get_signals` | Signals for a ticker (score, label, velocity) | `score`, `label`, `velocity`, `confidence` |
| `get_technical` | RSI, MACD, BB, SMA, candle patterns | `rsi14`, `macd`, `technicalScore`, `candlePattern` |
| `get_fundamentals` | P/E, ROE, revenue growth, valuation score | `peRatio`, `valuationScore`, `revenueGrowth` |
| `get_multifactor` | Composite 0-100 score + label | `finalScore`, `finalLabel`, `weights` |
| `get_insider` | Net buy/sell, largest transaction, 90d summary | `netSentiment`, `netShares`, `largestBuy` |
| `get_garch_volatility` | **[NEW]** GARCH vol, regime, forecast | `volRegime`, `currentAnnualizedVol`, `forecast5d` |
| `get_kalman_trend` | **[NEW]** Kalman filtered trend, velocity, uncertainty | `trendDirection`, `trendVelocity`, `uncertainty` |
| `get_portfolio` | Holdings, weights, net sentiment | `holdings`, `netImpactScore` |
| `get_risk` | VaR, Sharpe, max drawdown, stress tests | `var95`, `sharpe`, `maxDrawdown` |
| `get_correlation` | Correlation matrix for tickers | `matrix`, `highCorrelationPairs` |
| `get_backtest` | Historical strategy performance | `totalReturn`, `sharpe`, `winRate`, `maxDrawdown` |
| `get_entry_exit` | Entry levels, targets, stop loss, Kelly size | `aggressiveEntry`, `targets`, `stopLoss`, `kellyPct` |
| `search_articles` | TF-IDF article search | `articles[].title`, `articles[].sentimentScore` |
| `get_causal_chain` | LLM macro event analysis | `causalSteps`, `sectorImpacts`, `portfolioExposure` |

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

---

## 8. Longer-Term Backlog (P2)

These are lower-urgency items that can be planned for a future sprint.

### B30 — Authentication (NestJS Guards + JWT)
- `@nestjs/passport` + `passport-jwt` for stateless JWT validation

### B31 — Semantic Search via Gemini Embeddings
- Use `text-embedding-004` to generate embeddings for semantic search.

### B33 — Backend Unit Tests (Scoring + Risk Math)
- Priority test files: scoring formulas, risk math, GARCH, HMM.

### B34 — Add shadcn/ui
- Install shadcn/ui and use it for new components to avoid raw Tailwind.

---

## 9. Recently Completed

### April 10, 2026 Sprint
| ID | Feature | Status |
|----|---------|--------|
| FIX | **Gemini Rate Limiting** — Mitigated 429 rate limit errors with exponential backoff, jitter, and increased request intervals in `GeminiService`. | ✅ DONE |
| FIX | **UI/UX Links** — Improved navigation by adding 'Quant Tools' and 'New Analysis' buttons to the Analysis page header, linking seamlessly with auto-fill parameters via `useSearchParams()`. | ✅ DONE |
| FIX | **Duplicate Signals** — Fixed signal deduplication in `SignalsService` to normalize URLs and titles, effectively handling varying structures for identical articles. | ✅ DONE |
| FIX | **Price Data Fallbacks** — Added error handling and established structural fallback strategies for yfinance data sourcing in Python NLP service. | ✅ DONE |
| FEAT | **Dashboard Sector Recommendations** — Refactored Sector Heatmap to dynamically present the "Top Pick" ticker and multi-factor score per sector. | ✅ DONE |
| FEAT | **TimesFM Quant Model** — Added new `TimesFMService` to the API to simulate Google's Foundation Model for zero-shot time-series forecasting. Registered the endpoint, integrated it into the frontend `Quant` interactive suite, and listed it in documentation. | ✅ DONE |

### April 9, 2026 Sprint
| ID | Feature | Status |
|----|---------|--------|
| FIX-01 | **Signal deduplication** | ✅ DONE |
| FIX-02 | **Analysis API field name** | ✅ DONE |
| FIX-03 | **Analysis page crash prevention** | ✅ DONE |
| FIX-04 | **Gemini 429 rate-limit** | ✅ DONE |
| FIX-05 | **ChatPanel hidden on /chat route** | ✅ DONE |
| FIX-06 | **postChat history not sent** | ✅ DONE |
| FIX-07 | **Macro page trigger UI** | ✅ DONE |
| B-MCP-1 | **MCP tool manifest endpoint** | ✅ DONE |
| B-MCP-2 | **Ticker-context chat endpoint** | ✅ DONE |
| B-MCP-3 | **Quant tools in Gemini** | ✅ DONE |
| B-MCP-4 | **Chat history preserved** | ✅ DONE |
| B-GUI-10 | **Sector news articles** | ✅ DONE |
| B-GUI-11 | **Animated TechnicalChart** | ✅ DONE |
| B-GUI-12 | **Chart CSS animations** | ✅ DONE |
| B-CACHE-1 | **SWR ticker cache hooks** | ✅ DONE |
| B29 | **HMM backend** | ✅ DONE |
| B26 | **Linear Regression backend** | ✅ DONE |
| B-QUANT-UI | **Regression + HMM quant tools in UI** | ✅ DONE |

### April 8, 2026 Sprint
| ID    | Feature | Status |
|-------|---------|--------|
| B-D01 | Full Docker containerization | ✅ DONE |
| B-D02 | NLP/FinBERT SSL fix | ✅ DONE |
| B-D03 | Dashboard market charts | ✅ DONE |
| B-D04 | Sector heatmap sparklines | ✅ DONE |
| B21   | Quant interactive tools tab | ✅ DONE |
| B-D05 | Global AI chat panel on every page | ✅ DONE |
| B-D06 | Portfolio add ticker modal | ✅ DONE |
| B-D07 | Portfolio deep research modal | ✅ DONE |
| B-D08 | LLM migration: Ollama → Gemini 2.0 Flash | ✅ DONE |
| B-D09 | Backend unit tests | ✅ DONE |
| B-D10 | Frontend tests | ✅ DONE |
