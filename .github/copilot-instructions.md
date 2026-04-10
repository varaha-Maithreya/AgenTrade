# GeoThread — Workspace Instructions

## Project Overview
GeoThread is an offline-first, institutional-grade market intelligence platform. AI-powered news sentiment, technical analysis, multi-factor scoring, causal chain reasoning, and quantitative strategies.

## Architecture
- **Frontend**: Next.js 15 (App Router) + Tailwind CSS + shadcn/ui + Recharts/Lightweight Charts — `apps/web/`
- **Backend API**: NestJS 11 + Prisma + BullMQ — `apps/api/`
- **NLP Service**: Python FastAPI + FinBERT + spaCy — `apps/nlp/`
- **Local LLM**: Ollama (Mistral/Llama3) for causal analysis — replaces Anthropic Claude
- **Database**: PostgreSQL 16 — `docker-compose.yml`
- **Queue/Cache**: Redis 7 — `docker-compose.yml`

## Key Principles
1. **Offline-first**: No paid API dependencies. Use web scraping (RSS, SEC EDGAR, Yahoo Finance) over paid APIs
2. **Deterministic scoring**: Signal scores are pure math — never LLM-generated numbers
3. **Separation of concerns**: Python = AI inference only, NestJS = business logic, Next.js = display only
4. **Professional UI**: Bloomberg/TradingView-grade dark theme. No toy dashboards
5. **Queue resilience**: BullMQ queues survive service restarts. Jobs wait and resume
6. **Type safety**: Strict TypeScript everywhere. No `any` types in new code

## Coding Standards
- NestJS: Use modules, services, controllers pattern. Injectable dependencies
- React: Server Components by default. Client Components only when needed (interactivity)
- Tailwind: Use CSS variables for theming. Dark mode as default
- Prisma: Always use transactions for multi-table writes
- Error handling: Validate at system boundaries (API endpoints, queue processors). Not in internal functions
- No console.log in production code — use NestJS Logger

## File Structure Conventions
- `apps/api/src/<feature>/` — module + service + controller per feature
- `apps/web/src/app/` — Next.js App Router pages
- `apps/web/src/components/` — Reusable UI components
- `apps/web/src/lib/` — API client, utilities, types
- `apps/nlp/services/` — Python ML services

## Testing
- Backend: Jest + supertest for e2e
- Frontend: Vitest + React Testing Library
- Python: pytest

## Environment
- Local LLM via Ollama on localhost:11434
- PostgreSQL on localhost:5432
- Redis on localhost:6379
- Python NLP on localhost:8000
- NestJS API on localhost:3001
- Next.js on localhost:3000
