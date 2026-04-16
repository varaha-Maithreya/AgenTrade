# AgenTrade — Swarm Intelligence Workspace

Always use subagents. Use Gemini CLI, GitHub Copilot CLI, and MCP tools to delegate tasks. Route to FREE (0x) models first.

## Project Overview
AgenTrade is an online-first, institutional-grade market intelligence platform. AI-powered news sentiment, technical analysis, multi-factor scoring, causal chain reasoning, and quantitative strategies.

## Architecture
- **Frontend**: Next.js 15 (App Router) + Tailwind CSS + shadcn/ui + Recharts/Lightweight Charts — `apps/web/`
- **Backend API**: NestJS 11 + Prisma + BullMQ — `apps/api/`
- **NLP Service**: Python FastAPI + FinBERT + spaCy — `apps/nlp/`
- **LLM**: Gemini 2.0 Flash via Google AI Studio — `apps/api/src/llm/gemini.service.ts`
- **MCP Server**: `apps/api/src/mcp-server.ts` — Exposes 20+ trading tools via stdio
- **Database**: PostgreSQL 16 — `docker-compose.yml`
- **Queue/Cache**: Redis 7 — `docker-compose.yml`

## Swarm Intelligence Orchestration

### Model Cost Tiers (GitHub Copilot CLI)
ALWAYS route tasks to the cheapest model that can handle them:

| Tier | Rate | Models | Use For |
|------|------|--------|---------|
| FREE (0x) | $0 | GPT-5 mini, GPT-4.1 | Grep, search, file reads, simple edits, docs, formatting |
| CHEAP (0.33x) | Low | GPT-5.4 mini, Claude Haiku 4.5 | Code review, test gen, data transforms |
| STANDARD (1x) | Normal | GPT-5.4, Claude Sonnet 4.6/4/4.5 | Complex features, refactoring |
| PREMIUM (3x) | High | Claude Opus 4.6/4.5 | ultrathink, architecture, security |

### Subagent Delegation Rules
1. **Always prefer CLI subagents** for tasks outside current context
2. **GitHub Copilot CLI** with `--model gpt-4.1` for FREE exploration
3. **Gemini CLI** for large-context research (free tier)
4. **Never use Opus for**: grep, search, file listing, formatting, docs
5. **Escalation**: FREE model → CHEAP → STANDARD → PREMIUM

### MiroFish-Style Swarm Patterns
1. **Parallel Research**: Spawn FREE-tier agents to explore codebase simultaneously
2. **Hierarchical Execution**: Opus plans → GPT-4.1 workers execute subtasks
3. **Consensus Voting**: 3 agents with different models compare outputs
4. **Progressive Refinement**: FREE drafts → CHEAP reviews → STANDARD finalizes

### AgenTrade MCP Tools (exposed via MCP server)
- `search_articles` — Semantic search across news database
- `get_intelligence_report` — Full RAG analysis report
- `web_search` — Live web search
- `get_price` — Latest stock quote
- `get_garch_volatility` — GARCH(1,1) volatility analysis
- `get_kalman_trend` — Kalman filter trend detection
- `get_regression_forecast` — OLS regression with confidence bands
- `get_monte_carlo_stock` — Monte Carlo simulation
- `get_hmm_regime` — Hidden Markov regime detection
- `get_timesfm_forecast` — TimesFM foundation model forecast
- `get_quant_portfolio_risk` — Portfolio risk metrics
- `get_quant_correlation_matrix` — Cross-asset correlation
- `compare_relative_value` — Relative value comparison
- `price_option_black_scholes` — Options pricing + Greeks
- `build_option_chain` — Multi-expiry theoretical chain

### Thinking Modes
- Simple edits, grep, search → effort: low
- Standard coding → effort: high  
- Complex multi-file refactors → `think hard` / `think harder`
- Architecture, security, critical debugging → `ultrathink` (effort: max)

## Key Principles
1. **Online-first**: Use FMP for reliable data, with fallback to Google Finance scraping
2. **Deterministic scoring**: Signal scores are pure math — never LLM-generated numbers
3. **Separation of concerns**: Python = AI inference only, NestJS = business logic, Next.js = display only
4. **Professional UI**: Bloomberg/TradingView-grade dark theme. No toy dashboards
5. **Queue resilience**: BullMQ queues survive service restarts. Jobs wait and resume
6. **Type safety**: Strict TypeScript everywhere. No `any` types in new code
7. **Cost efficiency**: Always use the cheapest model that can handle the task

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
- `.github/agents/` — Copilot agent definitions (swarm workers)
- `.github/instructions/` — Copilot skill instructions
- `scripts/swarm/` — CLI swarm orchestration scripts

## Testing
- Backend: Jest + supertest for e2e
- Frontend: Vitest + React Testing Library
- Python: pytest

## Environment
- Gemini LLM: via GEMINI_API_KEY env variable
- PostgreSQL on localhost:5432
- Redis on localhost:6379
- Python NLP on localhost:8000
- NestJS API on localhost:3001
- Next.js on localhost:3000
- MCP Server: `npx ts-node apps/api/src/mcp-server.ts` (stdio transport)
- API Auth Header: `X-TRADER-KEY: your_secure_trader_key_here`
