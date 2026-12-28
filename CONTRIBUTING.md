# Contributing to AgenTrade

Thank you for helping improve AgenTrade! Contributions, bug reports, reproducible benchmarks, and documentation improvements are welcome.

## High-Impact Areas

If you're looking for a place to start:

- **Broker adapters (paper trading first):** Implement connectors (e.g., Alpaca paper API, CCXT) that route every order through the deterministic risk guard in `apps/api/src/trading/risk-guard.ts`.
- **Neo4j Causal RAG reliability:** Improve graph ingestion timeouts, retries, and multi-hop retrieval quality.
- **Reproducible benchmarks:** Add out-of-sample backtest scripts and comparison reports (including fees, slippage, spread, and SPY baseline).
- **Swarm evaluation & prompt quality:** Add structured reflection loops, hallucination checks, and eval suites for the multi-agent research layer.

## Local Setup

Prerequisites: Docker Desktop, Node.js 18+ (CI uses Node 20), and Python 3.11.

```bash
cp .env.example .env
# Set POSTGRES_PASSWORD, REDIS_PASSWORD, NEO4J_PASSWORD, and GRAFANA_ADMIN_PASSWORD
docker compose up -d
```

## Verification & Test Commands

Please run the relevant checks before opening a pull request.

### API (`apps/api`)

```bash
cd apps/api
npm ci
npx prisma generate
npx tsc --noEmit
npx jest
npm run build
```

### Web (`apps/web`)

```bash
cd apps/web
npm ci
npx tsc --noEmit
npm run test
NEXT_PUBLIC_API_URL=http://localhost:3001 npm run build
```

### Docker Compose Config

```bash
docker compose config --quiet
```

## Pull Request Guidelines

- Fork the repo and create a focused branch from `main` (e.g., `feat/alpaca-paper-adapter`, `fix/neo4j-timeout`).
- Keep changes minimal and include unit tests for new logic.
- **Never commit** API keys, `.env` files, personal data, runtime logs, coverage binaries, or copyrighted datasets/books (`apps/ml/data/books/` is gitignored for a reason).
- **Safety invariant:** Any new trading or execution path must default to simulation/paper mode and pass through `apps/api/src/trading/risk-guard.ts`.
- Update documentation (`README.md` or `.env.example`) when adding configuration variables or user-facing features.
