<div align="center">
  <img src="./assets/hero-banner.svg" alt="AgenTrade — Multi-Agent Quant Platform" width="100%" />

  <br />

  <p>
    <a href="https://github.com/varaha-Maithreya/AgenTrade/stargazers"><img src="https://img.shields.io/github/stars/varaha-Maithreya/AgenTrade?style=for-the-badge&color=F59E0B&labelColor=0F172A" alt="Stars" /></a>
    <a href="https://github.com/varaha-Maithreya/AgenTrade/network/members"><img src="https://img.shields.io/github/forks/varaha-Maithreya/AgenTrade?style=for-the-badge&color=38BDF8&labelColor=0F172A" alt="Forks" /></a>
    <a href="https://github.com/varaha-Maithreya/AgenTrade/issues"><img src="https://img.shields.io/github/issues/varaha-Maithreya/AgenTrade?style=for-the-badge&color=818CF8&labelColor=0F172A" alt="Issues" /></a>
    <a href="https://github.com/varaha-Maithreya/AgenTrade/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/varaha-Maithreya/AgenTrade/ci.yml?branch=main&style=for-the-badge&label=CI&labelColor=0F172A" alt="CI" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-10B981?style=for-the-badge&labelColor=0F172A" alt="License: MIT" /></a>
  </p>

  <p>
    <strong>Enterprise trading dashboards meet multi-agent LLM reasoning, honest backtesting, and causal knowledge graphs.</strong>
  </p>
</div>

<p align="center">
  <img src="dashboard.png" alt="AgenTrade Dashboard" width="880" />
</p>

> **Research & paper-trading only:** AgenTrade has **no live broker order execution** and is not financial advice. All strategies execute in backtests or a simulated paper account behind deterministic risk limits.

---

## Why AgenTrade

Traditional trading bots execute well but lack reasoning; research-grade AI swarms reason well but live in raw terminal scripts. **AgenTrade unifies both** into a multi-tenant, full-stack quantitative workspace—pairing an interactive Next.js dashboard with honest out-of-sample backtesting, rule-based paper trading with hard risk rails, specialized AI agents, live financial NLP, and a Neo4j supply-chain graph.

---

## Core Capabilities

| Module | What It Does | Stack |
| :--- | :--- | :--- |
| **Honest Backtesting Engine** | Tests MA cross, RSI reversion, news-signal follow, and buy-and-hold over 2–20 years of daily data with slippage, spread, commission, SPY comparison, and a held-out final 30% split. | `TypeScript` · `Prisma` |
| **Signal Lab & Pre-Trade Gate** | Scores news, insider, earnings, short-interest, dark-pool, and price cues by excess rank correlation vs. SPY; promotes cues only if they survive out-of-sample (`t >= 2`). | `TypeScript` · `PostgreSQL` |
| **Rule-Based Paper Trading** | Runs a deterministic trend rule behind hard risk guardrails (position cap, risk/trade, stop loss, daily loss cap, drawdown halt, max trades/day, kill switch). No LLM places trades. | `NestJS` · `BullMQ` |
| **Growth Portfolio Buckets** | Compares target asset-allocation buckets against portfolio holdings, flags concentration risk, suggests new-money routing, and backtests rebalanced mixes vs. SPY. | `Next.js` · `NestJS` |
| **Multi-Agent Swarm + MCP** | Fundamental, Technical, Risk, and Sentiment agents debate signals via an interactive MCP chat interface. | `Gemini` · `Groq` · `MCP` |
| **Causal Knowledge Graph** | Maps supply chains, executive networks, and macro dependencies to surface downstream ripple effects. | `Neo4j` · `Causal RAG` |
| **Real-Time Market NLP** | Streams financial news sentiment scoring, entity/region extraction, forecasting hooks, and Bubblewrap-sandboxed Python execution. | `FastAPI` · `DistilRoBERTa` · `Aho-Corasick` · `Geopy` · `bwrap` |
| **Multi-Tenant Core** | Isolated user sessions, portfolios, API keys, dynamic watchlists, Prometheus/Grafana monitoring, and background queues. | `Next.js` · `NestJS` · `PostgreSQL` · `Redis` · `BullMQ` |

---

## Architecture

```mermaid
graph TD
    A["Next.js Dashboard"] <-->|"REST / WebSockets"| B["NestJS API Gateway"]
    B <-->|"Prisma"| C[("PostgreSQL (Users, Portfolios, History)")]
    B <-->|"Cache & BullMQ"| D[("Redis")]
    B <-->|"Causal RAG"| E[("Neo4j Knowledge Graph")]
    B <-->|"HTTP / JSON"| F["FastAPI NLP & ML Service"]
    F --> G["DistilRoBERTa Sentiment"]
    F --> H["Aho-Corasick NER & Geopy"]
    F --> I["Bubblewrap Python Sandbox"]
    B <-->|"Research & Debate"| J["Multi-Agent Swarm (Gemini / Groq / MCP)"]
    B --> K["Deterministic Risk Guard & Paper Account"]
```

---

## Quickstart

**Prerequisites:** [Docker Desktop](https://www.docker.com/products/docker-desktop/) · [Node.js 18+](https://nodejs.org/) · [Python 3.11](https://www.python.org/downloads/)

### 1. Configure Environment Variables

Never commit your API keys. Copy the template and set your credentials:

```bash
cp .env.example .env
```

Add optional keys such as `GEMINI_API_KEY`, `GROQ_API_KEY`, `MASSIVE_API_KEY`, etc. (a free Gemini key is available from Google AI Studio).

**Set real passwords.** `docker compose` refuses to start until `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `NEO4J_PASSWORD`, and `GRAFANA_ADMIN_PASSWORD` are set in `.env`, and `DATABASE_URL` / `REDIS_URL` must use the same passwords. Generate each with:

```bash
openssl rand -hex 24
```

> **Upgrading an existing install?** Docker volumes keep the password they were initialized with. Either rotate them in place or start fresh with `docker compose down -v` (which deletes stored data):
>
> ```bash
> docker compose exec postgres psql -U agentrade -c "ALTER USER agentrade PASSWORD 'your-new-password';"
> docker compose exec neo4j cypher-shell -u neo4j -p '<old-password>' "ALTER CURRENT USER SET PASSWORD FROM '<old-password>' TO 'your-new-password';"
> ```

### 2. Boot Databases & Core Services

```bash
docker compose up -d
```

### 3. Launch Backend, Dashboard & Python NLP Service

```bash
# macOS / Linux
./start-agentrade.sh
```

```powershell
# Windows (PowerShell)
.\start-agentrade.ps1
```

### 4. Open the Dashboard

Navigate to **[http://localhost:3000](http://localhost:3000)**.

Every service binds to `127.0.0.1` only, so nothing is exposed to other devices on your network. Do not port-forward AgenTrade directly to the internet.

---

## Backtests, Buckets, Paper Trading & Signal Lab

Open these windows from the left rail of the dashboard:

- **Backtest** — Fetch 2–20 years of daily history (Massive, FMP, or yfinance) or export CSV, then test MA cross, RSI reversion, news-signal follow, or buy-and-hold. Orders fill at the next day's open with slippage, spread, and commission. Equity is marked to market daily and compared against buy-and-hold of the same ticker, SPY, and a held-out final 30% split.
- **Buckets** — Split capital into target buckets (e.g., core index, growth leaders, high-growth picks, cash). AgenTrade compares the plan against your Portfolio holdings, flags single stocks above a concentration limit, shows where new money should go without selling, and backtests the rebalanced target mix against SPY. Templates are educational starting points, not advice.
- **Paper Trading** — A simulated account (never a real broker). Set `TRADING_LOOP_ENABLED=true` and `TRADING_LOOP_TICKERS`. Every 15 minutes during market hours it enforces stop losses; in the last 30 minutes of each session it runs a fixed trend rule (BULL regime, stable volatility, price above 200-day average, volume confirmation) sized through `.env` risk limits (`RISK_MAX_POSITION_PCT`, `RISK_PER_TRADE_PCT`, `RISK_STOP_LOSS_PCT`, `RISK_MAX_DAILY_LOSS_PCT`, `RISK_MAX_DRAWDOWN_PCT`, `RISK_MAX_TRADES_PER_DAY`, and `TRADING_KILL_SWITCH`). No LLM makes trade decisions.
- **Signal Lab** — Evaluates sentiment and alternative cues (news tone trend, news/price divergence, attention spikes, insider clusters, post-earnings drift, short-interest pressure, dark-pool share) alongside price baselines (12–1m momentum, volume accumulation, distance from 200-day average, short-term reversal) by rank correlation against next 5-, 20-, and 60-day excess returns vs. SPY. Direction is chosen on the first 70% of history and marked **proven** only if it holds up on the final 30% with `|t| >= 2`. Events apply on the following trading day to prevent lookahead bias.
- **Growth Candidates** — Replays the trend rule over 10 years of each ticker, checks today's proven cues and momentum, and marks names eligible only if the rule held up out-of-sample and no proven cue is negative.
- **Pre-Trade Gate** — Enabled by default (`TRADING_GATE_ENABLED=true`), rejecting simulated buys that fail the 10-year history check with explicit reasons. `POST /api/prices/history/download-many` fetches history for up to 50 tickers at once.

A sensible workflow: backtest a rule over 10+ years against SPY, paper trade it for at least 2–3 months, and evaluate risk thoroughly before ever considering live capital elsewhere.

---

## Current State & Known Limitations (Alpha)

We want to be transparent about what is still rough — **contributions welcome:**

- **No Live Execution:** AgenTrade cannot place orders with real brokers yet. It supports backtests and a simulated paper account only. Any future broker connector (e.g., Alpaca paper API) should route through `apps/api/src/trading/risk-guard.ts`.
- **Neo4j Causal Graph Stability:** Graph ingestion pipelines can time out, and multi-hop Causal RAG retrieval still needs refinement.
- **Swarm Reflection & Prompt Tuning:** The multi-agent debate layer works for exploration, but prompts still need stricter multi-stage reflection and verification loops.
- **Quant Model Stress-Testing:** Several quantitative modules and indicators still need broader out-of-sample stress testing and reproducible benchmark scripts.

---

## Roadmap

- [ ] **Phase 1:** Stabilize Neo4j ingestion pipelines and refine Causal RAG prompt injection.
- [ ] **Phase 2:** Add CCXT and Alpaca connectors for live paper-trading execution through `risk-guard.ts`.
- [ ] **Phase 3:** Upgrade the LLM Swarm with stricter structured reflection and evaluation loops.
- [x] **Phase 4:** Backtesting engine with costs, benchmarks, held-out splits, and historical charting on the dashboard.

---

## Verification & Test Suite

AgenTrade includes **327 unit tests** (202 API Jest tests + 125 Web Vitest tests) covering backtest engine costs and out-of-sample splits, Signal Lab anti-lookahead and promotion rules, risk-guard limits, paper account accounting, portfolio buckets, and UI components:

```bash
# API (NestJS + Prisma + Jest)
cd apps/api && npm ci && npx prisma generate && npx tsc --noEmit && npx jest && npm run build

# Web (Next.js + Vitest)
cd apps/web && npm ci && npx tsc --noEmit && npm run test && NEXT_PUBLIC_API_URL=http://localhost:3001 npm run build
```

---

## Contributing

Contributions, bug reports, and benchmark improvements are welcome — see [CONTRIBUTING.md](./CONTRIBUTING.md) for guidelines and [SECURITY.md](./SECURITY.md) for security reporting:

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

---

## Acknowledgements & Inspiration

- **[TradingAgents](https://github.com/TauricResearch/TradingAgents):** Inspired the persona-based multi-agent debate architecture (Fundamentals, Market, News, and Sentiment analysts).
- **[Vibe-Trading](https://github.com/HKUDS/Vibe-Trading):** Inspired the financial data toolset covering fundamentals, news, and options endpoints.
- **[Freqtrade](https://github.com/freqtrade/freqtrade):** Inspired the vision for a transparent, open-source systematic trading platform.

---

## Disclaimer

**AgenTrade is experimental research software.** Algorithmic trading involves substantial risk of financial loss. This software is provided solely for educational, research, and simulated paper-trading purposes — **it does not execute real orders and is not financial advice.** The maintainers are not responsible for any financial losses incurred from using or modifying this software.

## License

Released under the [MIT License](./LICENSE).
