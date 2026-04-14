# AgenTrade Architecture and Reasoning Map

## System Topology

- Frontend: Next.js application (`apps/web`) for dashboard, analysis, quant lab, chat, sector and portfolio workflows.
- Core API: NestJS application (`apps/api`) with feature modules for ingestion, analysis, overview, quant, signals, chat, and orchestration.
- NLP Sidecar: FastAPI service (`apps/nlp`) for sentiment/entity/event inference and forecasting helpers.
- Persistence: PostgreSQL (durable state), Redis (cache, dedup, queue backend, chat/session state), BullMQ (async article analysis jobs).

## End-to-End Data Flow

1. Ingestion cycle loads active universe from company table plus watchlist.
2. Multi-source adapters pull news in parallel.
3. Redis dedup and velocity counters filter and enrich raw articles.
4. New articles are saved to Postgres and queued to BullMQ (`analysis` queue).
5. Worker performs NLP analysis and generates deterministic signals/alerts.
6. Overview and analysis endpoints aggregate quotes, indicators, fundamentals, and signals.
7. Frontend widgets and analysis page render this data; quant endpoints add model forecasts and scenarios.

## Module Responsibility Map

- Ingestion: source adapters, scheduler, dedup, queue producer.
- Analysis: single-ticker aggregation and entry/exit calculations.
- Overview: market sentiment, sector heat, market overview cards.
- Quant: Monte Carlo, regression, Kalman, GARCH, optimization, options pricing.
- Chat/LLM: tool-routed assistant responses with Gemini primary and Groq fallback.

## Design Reasoning

- Deterministic scoring is separated from LLM output for auditability.
- Async queue decouples ingestion from heavy NLP processing.
- JIT ensure calls on analysis/quant endpoints reduce stale-data risk for user-triggered workflows.
- Multi-source ingestion with fallback improves resilience against provider outages and rate limits.

## Operational Risks and Controls

- Risk: provider outages or quotas. Control: source fan-out + fallback source + retries.
- Risk: stale chart history. Control: analysis endpoint accepts configurable history window (`days`).
- Risk: UI regressions in floating workspaces. Control: explicit layout/overflow constraints in quant workspace container.
