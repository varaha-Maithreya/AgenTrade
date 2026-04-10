# GeoThread — Implementation Plan & Kanban Board

> **Goal**: Offline-first, institutional-grade market intelligence platform.  
> **Stack**: NestJS 11 + Next.js 15 + Python FastAPI + Gemini 2.0 Flash + PostgreSQL + Redis + Docker  

---

## Architecture Overview

```
┌──────────────────────────────────────────────────────────────────┐
│                        Next.js 15 (Port 3000)                     │
│  Dashboard │ Signals │ News │ Analysis │ Portfolio │ Risk │ Chat   │
├──────────────────────────────────────────────────────────────────┤
│                        NestJS 11 (Port 3001)                      │
│  Ingestion │ Signals │ Technical │ Multi-Factor │ Quant │ Risk    │
│  Chat(LLM) │ Search  │ Orchestrator │ Learning │ Stream(SSE)     │
├─────────────┬──────────────┬───────────────────┬─────────────────┤
│ PostgreSQL  │    Redis     │   Python NLP      │   Gemini 2.0    │
│  (Port 5432)│  (Port 6379) │  (Port 8000)      │  Flash (cloud)  │
│  39 Models   │  BullMQ+Cache│  FinBERT+spaCy    │  gemini-2.0-flash│
└─────────────┴──────────────┴───────────────────┴─────────────────┘
```

---

## Kanban Board

### ✅ DONE

| ID  | Feature                        | Module                    | Owner          |
|-----|--------------------------------|---------------------------|----------------|
| D01 | Prisma schema (39 models)      | `apps/api/prisma/`        | backend        |
| D02 | NestJS core setup              | `apps/api/src/`           | backend        |
| D03 | News ingestion pipeline        | `ingestion/`              | data-engineer  |
| D04 | RSS feed scraper (12 sources)  | `ingestion/sources/rss`   | data-engineer  |
| D05 | Google Finance scraper         | `ingestion/sources/google` | data-engineer |
| D06 | BullMQ queue dedup             | `ingestion/`              | backend        |
| D07 | Signals scoring engine         | `signals/scoring/`        | quant          |
| D08 | Multi-factor scoring           | `multifactor/`            | quant          |
| D09 | Technical analysis (RSI, MACD) | `technical/`              | quant          |
| D10 | Fundamental analysis           | `fundamentals/`           | quant          |
| D11 | Entry / exit calculator        | `entryexit/`              | quant          |
| D12 | Insider transaction tracking   | `insider/`                | data-engineer  |
| D13 | Portfolio management           | `portfolio/`              | backend        |
| D14 | Watchlist themes               | `watchlist/`              | backend        |
| D15 | News service + controller      | `news/`                   | backend        |
| D16 | Overview API                   | `overview/`               | backend        |
| D17 | Price service (Yahoo Finance)  | `prices/`                 | data-engineer  |
| D18 | Causal chain analysis (Ollama) | `causal/`                 | backend        |
| D19 | Python NLP service (FinBERT)   | `apps/nlp/`               | data-engineer  |
| D20 | Quant risk analytics           | `quant/`                  | quant          |
| D21 | SSE real-time streaming        | `stream/`                 | backend        |
| D22 | LLM Chat + 15 tool calls      | `chat/`                   | backend        |
| D23 | Semantic + Web search          | `search/`                 | backend        |
| D24 | Multi-agent orchestrator       | `orchestrator/`           | backend        |
| D25 | Continuous learning engine     | `learning/`               | quant          |
| D26 | Advanced risk management       | `risk/`                   | quant          |
| D27 | Next.js frontend (full)        | `apps/web/`               | frontend       |
| D28 | Dashboard page                 | `app/page.tsx`            | frontend       |
| D29 | Signals page                   | `app/signals/`            | frontend       |
| D30 | News feed page                 | `app/news/`               | frontend       |
| D31 | Analysis detail page           | `app/analysis/[ticker]/`  | frontend       |
| D32 | Portfolio page                 | `app/portfolio/`          | frontend       |
| D33 | Watchlist page                 | `app/watchlist/`          | frontend       |
| D34 | Macro Intel page               | `app/macro/`              | frontend       |
| D35 | Screener page                  | `app/screener/`           | frontend       |
| D36 | Sector detail page             | `app/sector/[slug]/`      | frontend       |
| D37 | AI Chat page                   | `app/chat/`               | frontend       |
| D38 | Risk dashboard page            | `app/risk/`               | frontend       |
| D39 | Dark theme + CSS variables     | `globals.css`             | ui-designer    |
| D40 | Docker Compose (all services)  | `docker-compose.yml`      | devops         |
| D41 | Agent team (10 agents)         | `.github/agents/`         | project-mgr    |
| D42 | Workspace instructions         | `copilot-instructions.md` | project-mgr    |

### ✅ DONE — Phase 1 (Core Polish)

| ID  | Feature                        | Module                    | Owner          |
|-----|--------------------------------|---------------------------|----------------|
| D62 | Error boundary components      | `web/src/components/ErrorBoundary.tsx` | frontend |
| D63 | Loading skeleton components    | `web/src/components/Skeleton.tsx` | frontend  |
| D64 | Toast notification system      | `web/src/components/Toast.tsx` + `lib/toast.ts` | frontend |
| D65 | API rate limit guard           | `api/src/middleware/rate-limit.ts` | backend |
| D66 | Request validation DTOs        | `api/src/common/dto/`     | backend        |
| D67 | Global exception filter        | `api/src/common/filters/` | backend        |
| D68 | Health check endpoint          | `api/src/health/`         | backend        |
| D90 | SWR cache warm-up on nav       | `web/src/lib/cache.ts`    | frontend       |
| D91 | Keyboard shortcuts (global)    | `web/src/lib/shortcuts.ts` + `components/KeyboardShortcuts.tsx` | frontend |
| D92 | Light/dark theme toggle        | `web/src/lib/theme.tsx` + `components/ThemeToggle.tsx` | frontend |

### ✅ DONE — Phase 2 (Data Enhancement)

| ID  | Feature                        | Module                    | Owner          |
|-----|--------------------------------|---------------------------|----------------|
| D69 | SEC EDGAR filing scraper       | `ingestion/sources/sec-edgar/` | data-engineer |
| D70 | FRED economic data ingestion   | `ingestion/sources/fred/` | data-engineer  |
| D71 | Earnings calendar integration  | `ingestion/sources/earnings/` | data-engineer |
| D75 | Dividend tracking              | `ingestion/sources/dividends/` | data-engineer |
| D76 | IPO calendar                   | `ingestion/sources/ipo/`  | data-engineer  |
| D93 | Yahoo Finance earnings scraper | `ingestion/sources/yahoo-earnings/` | data-engineer |
| D94 | Options flow data (CBOE)       | `ingestion/sources/options-flow/` | data-engineer |
| D95 | Dark pool activity tracking    | `ingestion/sources/darkpool/` | data-engineer |
| D96 | Crypto market data (CoinGecko) | `ingestion/sources/crypto/` | data-engineer |

### ✅ DONE — Phase 3 (Advanced Quant + Learning)

| ID  | Feature                        | Module                    | Owner          |
|-----|--------------------------------|---------------------------|----------------|
| D43 | Backtesting engine (3 strategies) | `quant/backtest.service.ts` | quant      |
| D44 | Signal backtesting + P&L tracking | `quant/backtest.service.ts` | quant      |
| D45 | Monte Carlo simulation (GBM)   | `quant/montecarlo.service.ts` | quant      |
| D46 | Portfolio optimization (MVO)   | `quant/optimizer.service.ts` | quant       |
| D47 | Efficient frontier generation  | `quant/optimizer.service.ts` | quant       |
| D48 | Risk parity portfolio          | `quant/optimizer.service.ts` | quant       |
| D49 | Kelly criterion sizing         | `quant/optimizer.service.ts` | quant       |
| D50 | Portfolio rebalancing engine   | `quant/optimizer.service.ts` | quant       |
| D51 | Black-Scholes options pricing  | `quant/options.service.ts` | quant         |
| D52 | Implied volatility solver      | `quant/options.service.ts` | quant         |
| D53 | Option chain builder           | `quant/options.service.ts` | quant         |
| D54 | Factor exposure analysis       | `quant/factor-exposure.service.ts` | quant |
| D55 | Factor return attribution (OLS)| `quant/factor-exposure.service.ts` | quant |
| D56 | Style box analysis             | `quant/factor-exposure.service.ts` | quant |
| D57 | Regime-switching detection (k-means) | `quant/regime-switching.service.ts` | quant |
| D58 | Markov transition matrix       | `quant/regime-switching.service.ts` | quant |
| D59 | Regime-adjusted forecast       | `quant/regime-switching.service.ts` | quant |
| D60 | Multi-asset regime analysis    | `quant/regime-switching.service.ts` | quant |
| D72 | Custom alert rules engine      | `signals/rules/`            | backend        |
| D73 | Bayesian conviction updating   | `learning/bayesian.service.ts` | quant     |

### ✅ DONE — Phase 4 (AI/ML Enhancement)

| ID  | Feature                        | Module                    | Owner          |
|-----|--------------------------------|---------------------------|----------------|
| D74 | RAG with local embeddings      | `search/rag.service.ts` + `embedding.service.ts` | backend |
| D77 | Summarization pipeline         | `nlp/summarization.service.ts` | backend     |
| D78 | Conversation memory (Redis)    | `chat/memory.service.ts`  | backend        |
| D97 | Named entity linking           | `nlp/entity-linking.service.ts` | backend  |
| D98 | Topic clustering (LDA-like)    | `nlp/topic-clustering.service.ts` | backend |
| D99 | Ollama model benchmark suite   | `chat/benchmark.service.ts` | backend      |
| D100| Agent planning + reflection    | `orchestrator/planner.service.ts` | backend |
| D102| Fine-tune FinBERT on finance   | `nlp/finetune/`           | data-engineer  |

### ✅ DONE — Phase 5 (Infrastructure)

| ID  | Feature                        | Module                    | Owner          |
|-----|--------------------------------|---------------------------|----------------|
| D79 | E2E tests (Jest + Supertest)   | `api/test/`               | backend        |
| D80 | Frontend tests (Vitest + RTL)  | `web/src/__tests__/`      | frontend       |
| D81 | CI/CD pipeline (GitHub Actions)| `.github/workflows/ci.yml`| devops         |
| D82 | Database backup/restore scripts| `scripts/`                | devops         |
| D83 | Logging infrastructure         | `api/src/common/logging/` | backend        |
| D84 | API documentation (Swagger)    | `api/src/` + `@nestjs/swagger` | backend   |
| D101| Monitoring (Prometheus+Grafana)| `monitoring/` + `docker-compose.yml` | devops |
| D103| Python tests (pytest, 96% cov) | `nlp/tests/`              | data-engineer  |
| D104| Quick start script             | `scripts/start.sh`        | devops         |
| D105| Comprehensive .env.example     | `.env.example`            | devops         |
| D106| Full Docker containerization   | `apps/*/Dockerfile` + `docker-compose.yml` | devops |
| D107| Dashboard market charts (SPY/QQQ/IWM) | `web/src/components/dashboard/market-chart.tsx` | frontend |
| D108| Sector heatmap sparklines       | `web/src/components/dashboard/sector-heatmap.tsx` | frontend |
| D109| Quant interactive tools tab     | `web/src/app/quant/page.tsx` | frontend |
| D110| Global AI chat panel (ChatPanel)| `web/src/components/chat/ChatPanel.tsx` | frontend |
| D111| Portfolio add ticker modal      | `web/src/components/portfolio/AddTickerModal.tsx` | frontend |
| D112| Portfolio deep research modal   | `web/src/components/portfolio/DeepResearchModal.tsx` | frontend |
| D113| Switched LLM: Ollama → Gemini 2.0 Flash | `api/src/llm/gemini.service.ts` | backend |

### 🔨 IN PROGRESS

| ID  | Feature                        | Module                    | Priority | Notes |
|-----|--------------------------------|---------------------------|----------|-------|
| P01 | npm install + dependency fix   | `apps/web/`, `apps/api/`  | P0       | Run `npm install` in both dirs |
| P02 | End-to-end integration test    | all services              | P0       | Start all 5 services, verify data flow |

### 📋 TODO — Remaining

| ID  | Feature                        | Module                    | Priority | Complexity |
|-----|--------------------------------|---------------------------|----------|------------|
| —   | All TODOs completed! 🎉        | —                         | —        | —          |

---

## Module Dependency Graph

```
Ingestion → NLP(Python) → Signals → Multi-Factor
                                   ↘ Overview
                                   ↘ News
                                   ↘ Alerts → SSE Stream
                                   ↘ Rules Engine (custom alert conditions)
                                   ↘ Entity Linking (companies, people, events)
                                   ↘ Topic Clustering (LDA-like)

Analysis ← Technical + Fundamental + Multi-Factor + Entry/Exit + Insider

Portfolio → Risk Dashboard
          → Learning Engine (evaluates prediction accuracy)
          → Bayesian Updating (per-ticker/label/source accuracy)
          → Optimizer (MVO, Risk Parity, Kelly)
          → Monte Carlo (portfolio & stock simulation)

Chat → [all services via tool calls]
     → Conversation Memory (Redis, auto-summarize)
     → Model Benchmark (multi-model comparison)

Orchestrator → Chat + Gemini (multi-agent)
             → Planner (task decomposition, dependency ordering)
             → Reflection (quality scoring, retry loop)

Search → Prisma + DuckDuckGo + RAG (semantic embeddings)
       → Hybrid search (70% semantic + 30% TF-IDF)
       → Similar articles, recency boosting

Causal → Ollama LLM (macro event analysis)
Quant  → Prisma price data (statistical analysis)
       → Backtest Engine (signal_follow, ma_cross, rsi_reversion)
       → Options Pricing (Black-Scholes, IV solver, chain builder)
       → Factor Analysis (value, momentum, quality, size, vol, growth)
       → Regime Detection (k-means clustering, Markov transitions)

Data Sources → SEC EDGAR (insider transactions, Form 4)
             → FRED (GDP, CPI, unemployment, rates, VIX)
             → Finnhub (earnings calendar, price data, dividends, IPOs)
             → Yahoo Finance (earnings)
             → CBOE (options chain, put/call ratio, max pain)
             → FINRA (dark pool volume, short interest)
             → CoinGecko (crypto prices, market cap, volume)

Infrastructure → Prometheus metrics (HTTP, DB, cache, signals)
               → Grafana dashboards (11 panels)
               → Structured JSON logging + slow query detection
               → Swagger API docs at /api/docs
               → E2E tests (Jest + Supertest + Vitest)
               → CI/CD (GitHub Actions: lint, typecheck, test, build)
               → DB backup/restore scripts
```

---

## How to Run

### Option A — Docker (Recommended)

```bash
# 1. Copy environment file
cp .env.example apps/api/.env

# 2. Add your Gemini API key to apps/api/.env
# GEMINI_API_KEY=your-key-here

# 3. Build and start all services
docker compose up --build -d

# 4. Watch logs
docker compose logs -f api

# Services:
# Next.js:    http://localhost:3000
# NestJS API: http://localhost:3001
# Swagger:    http://localhost:3001/api/docs
# Grafana:    http://localhost:3002 (admin/admin)
# Prometheus: http://localhost:9090
```

### Option B — Manual (Development)

```bash
# 1. Start infrastructure
docker compose up -d postgres redis

# 2. Install API dependencies + seed DB
cd apps/api
npm install
npx prisma migrate dev
npm run start:dev

# 3. Install NLP dependencies
cd apps/nlp
pip install -r requirements.txt
uvicorn main:app --port 8000

# 4. Install web dependencies
cd apps/web
npm install
npm run dev
```

### Monitoring Stack

```bash
# Start monitoring services
docker compose up -d prometheus grafana

# Prometheus: http://localhost:9090
# Grafana:      http://localhost:3002 (admin/admin)
# Swagger:      http://localhost:3001/api/docs
```

### Testing

```bash
# API E2E tests
cd apps/api
npm run test:e2e

# Frontend unit tests
cd apps/web
npm run test
npm run test:coverage
```

---

## Environment Variables

All are optional for offline-first mode. See `.env.example` for full list.

| Variable         | Default            | Required | Purpose                    |
|------------------|--------------------|----------|----------------------------|
| DATABASE_URL     | localhost:5432     | Yes      | PostgreSQL connection       |
| REDIS_HOST       | localhost          | Yes      | Redis connection            |
| GEMINI_API_KEY   | —                  | Yes      | Gemini 2.0 Flash LLM API key |
| GEMINI_MODEL     | gemini-2.0-flash   | No       | Gemini model to use          |
| NLP_SERVICE_URL  | localhost:8000     | Yes      | Python NLP service          |
| NEWSAPI_KEY      | —                  | No       | NewsAPI.org (optional)      |
| FINNHUB_KEY      | —                  | No       | Finnhub.io (prices, earnings, dividends, IPOs) |
| FRED_API_KEY     | —                  | No       | FRED economic data          |
| ALPHAVANTAGE_KEY | —                  | No       | Price history               |
| SWAGGER_ENABLED  | true               | No       | Enable Swagger docs         |
| LOG_LEVEL        | info               | No       | Log level (debug/info/warn/error) |
| LOG_FILE         | —                  | No       | File output for logs        |

---

## Key Design Decisions

1. **Gemini 2.0 Flash**: All LLM calls use Gemini 2.0 Flash via API key. Fast, cost-effective, capable.
2. **RSS over paid feeds**: 12 free RSS sources provide sufficient news coverage.
3. **RAG over vector DB**: Local embeddings via Gemini text-embedding-004. Hybrid search combines semantic + TF-IDF.
4. **Symbolic AI rules**: Deterministic trading rules complement probabilistic LLM analysis.
5. **Continuous learning**: Daily Bayesian updates evaluate signal accuracy, recommend weight adjustments.
6. **SSE over WebSockets**: Simpler server-push for real-time updates. Reconnects automatically.
7. **Rate limiting at guard level**: Per-IP rate limiting via NestJS guard, not middleware — integrates with DI system.
8. **Graceful degradation**: All external services (Ollama, NLP, FRED, SEC) have fallback behavior when unavailable.
9. **Structured JSON logging**: Machine-parseable logs with request IDs and duration tracking for observability.
10. **Prometheus metrics**: Native `/metrics` endpoint for infrastructure monitoring with Grafana dashboards.
11. **Agent planning**: Complex queries are decomposed into dependency-ordered sub-tasks with self-reflection and retry.
