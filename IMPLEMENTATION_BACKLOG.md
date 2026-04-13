# AgenTrade — Implementation Backlog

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
| B01  | ✅ **No `.env.example` with Gemini key documented** | `.env.example` | FIXED — Added `GEMINI_API_KEY=`, `GEMINI_MODEL=gemini-2.0-flash`, `GEMINI_EMBEDDING_MODEL=text-embedding-004` |
| B02  | ✅ **`node-exporter` missing from docker-compose** | `docker-compose.yml` | FIXED April 10 — Added `prom/node-exporter:latest` service |
| B03  | ✅ **`console.log` throughout production code** | 19 matches in `apps/api/src/` | FIXED April 10 — Replaced with `new Logger('ServiceName')` across all core files |
| B04  | ✅ **No BullMQ dead-letter queue or retry config** | `apps/api/src/ingestion/ingestion.module.ts` | FIXED April 10 — Configured attempts/backoff and added `onFailed` listener |
| B05  | ✅ **`baseUrl` deprecated in tsconfig** | `apps/api/tsconfig.json` | FIXED April 10 — Added `"ignoreDeprecations": "5.0"` |
| B06  | ✅ **RAG service still references Ollama in log** | `apps/api/src/search/rag.service.ts` line 127 | FIXED April 10 — Changed log message from "Ollama unavailable" to "Gemini unavailable" |
| B07  | ✅ **Chat page references Ollama in UI copy** | `apps/web/src/app/chat/page.tsx` | FIXED April 9 — Changed to "Powered by Gemini 2.0 Flash" |
| B08  | ✅ **All API endpoints are fully public** | All controllers | FIXED April 10 — Implemented `TraderAuthGuard` with `X-TRADER-KEY` requirement. |
| B09  | ✅ **Redis keys not namespaced** | `apps/api/src/common/redis-keys.ts` | FIXED April 10 — Prefix `agentrade:` added via `REDIS_KEYS` constants |
| B10  | ✅ **No signal cleanup job** | `apps/api/src/signals/signals.service.ts` | FIXED April 10 — Added `@Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)` cleanup job |

---

## 2. Design Issues

Issues that don't block operation but impact reliability, maintainability, or correctness.

| ID   | Issue | Location | Recommended Fix |
|------|-------|----------|-----------------|
| B11  | ✅ **Price data dual-sourcing** | `apps/api/src/prices/price.service.ts` | FIXED April 10 — Standardized to prioritize FMP with yfinance fallback. Added `storeHistory` helper. |
| B12  | ✅ **NLP service is hard dependency** | Ingestion processor | FIXED April 10 — Added graceful degradation with ticker detection fallback and [BASIC MODE] flagging |
| B13  | ✅ **`any` type in risk page** | `apps/web/src/app/risk/page.tsx` | FIXED April 10 — Verified typed as `PositionSizeResult` |
| B14  | ✅ **`any` type in price chart** | `apps/web/src/components/analysis/price-chart.tsx` | FIXED April 10 — Typed as `IChartApi` |
| B15  | ✅ **`shadcn/ui` not installed** | `apps/web/package.json` | FIXED April 10 — Installed and initialized shadcn/ui |
| B16  | ✅ **Ingestion sources silent retry-loop exits** | `apps/api/src/ingestion/sources/` | FIXED April 10 — Implemented `IngestionErrorReporter` and updated key services. |
| B17  | ✅ **No distributed tracing** | Cross-service requests | FIXED April 10 — `CorrelationInterceptor` and `CorrelationMiddleware` manage `x-request-id`. |
| B18  | ✅ **`ArticleEmbedding` table never populated** | `apps/api/src/search/embedding.service.ts` | FIXED April 10 — Added background cron job to index unindexed articles every 10 mins |
| B19  | ✅ **No `node-exporter` in docker-compose** | `docker-compose.yml` | FIXED April 10 — Same as B02 |
| B20  | ✅ **IMPLEMENTATION.md still references Ollama** | `IMPLEMENTATION.md` | FIXED April 11 — Updated all 5 Ollama references to Gemini |

---

## 3. Testing Gaps

| Layer | Current State | Gap | Recommended Action |
|-------|--------------|-----|-------------------|
| **Backend unit tests** | Unit tests created | Service integration tests, E2E coverage missing | Add Jest unit tests for signals/news/portfolio |
| **Frontend API client** | Unit tests created | Dashboard, analysis, risk page tests missing | Add Vitest + RTL page tests |
| **Python integration** | Mock-only | Never tests real FinBERT path | Add real model integration test suite |
| **Scoring formula** | Untested | Deterministic formula needs tests | Add property-based tests for scoring |

---

## 4. High-Value Missing Features (P1)

### B22 — Global Search Page
- **Status**: ✅ DONE April 10  
- Implemented `/search` page with high-density terminal results, mode switching (Intelligence DB vs Web), and quick analysis links.

### B23 — Risk Page: Correlation Matrix + Sector Pie Chart
- **Status**: ✅ DONE April 10  
- Implemented `CorrelationMatrix`, `SectorPie`, and `ConcentrationBars` with Recharts.

### B24 — Signal Cleanup Cron
- **Status**: ✅ DONE April 10  
- Implemented in `SignalsService` with 7-day cutoff.

---

## 5. New Quantitative Models

### B27 — GARCH(1,1) Volatility Model
- **Status**: ✅ DONE April 10  
- Implemented recursive volatility clustering model in `QuantService`.

### B28 — Kalman Filter (Adaptive Trend Estimation)
- **Status**: ✅ DONE April 10  
- Implemented recursive Bayesian trend estimator in `QuantService`.

---

## 9. Recently Completed

### April 10, 2026 Sprint
| ID | Feature | Status |
|----|---------|--------|
| SEC | **Institutional Security** — Implemented `TraderAuthGuard` requiring `X-TRADER-KEY` for all sensitive API endpoints. | ✅ DONE |
| DATA | **Price Data Standardization** — Prioritized institutional FMP feeds with automated fallback to yfinance for 100% coverage. | ✅ DONE |
| REL | **Ingestion Resilience** — Added `IngestionErrorReporter` for structured failure tracking across all data sources. | ✅ DONE |
| REL | **Distributed Tracing** — Added `x-request-id` correlation across all middleware and interceptors. | ✅ DONE |
| FEAT | **GARCH(1,1) Volatility Model** — Implemented recursive volatility clustering model and registered tool for AI. | ✅ DONE |
| FEAT | **Kalman Filter** — Implemented adaptive trend estimation model and registered tool for AI. | ✅ DONE |
| FEAT | **Risk Page Visualizations** — Added Correlation Matrix, Sector Pie Chart, and Concentration Risk Bars. | ✅ DONE |
| FEAT | **Article Embedding Job** — Added background cron to index unindexed articles for semantic search. | ✅ DONE |
| FEAT | **shadcn/ui** — Installed and initialized shadcn/ui in the web application. | ✅ DONE |
| FIX | **Backend Logging** — Replaced all `console.log` statements with NestJS `Logger`. | ✅ DONE |
| FIX | **Redis Namespacing** — Implemented `agentrade:` prefix for all Redis keys. | ✅ DONE |
| FIX | **Signal Cleanup** — Added daily cron job to delete signals older than 7 days. | ✅ DONE |
| FIX | **TypeScript Types** — Fixed `any` types in risk page and price charts. | ✅ DONE |
| FIX | **Infra Metrics** — Added `node-exporter` to docker-compose for Grafana observability. | ✅ DONE |
| FIX | **Gemini Rate Limiting** — Mitigated 429 rate limit errors with exponential backoff. | ✅ DONE |
