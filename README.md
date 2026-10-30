<div align="center">
  <h1>📈 AgenTrade</h1>
  <p><strong>The Bridge Between Enterprise Trading Dashboards & Multi-Agent LLM Swarms</strong></p>
  
  <p>
    <a href="https://github.com/yourusername/agentrade/stargazers"><img src="https://img.shields.io/github/stars/yourusername/agentrade?style=for-the-badge&color=yellow" alt="Stars"></a>
    <a href="https://github.com/yourusername/agentrade/network/members"><img src="https://img.shields.io/github/forks/yourusername/agentrade?style=for-the-badge&color=blue" alt="Forks"></a>
    <a href="https://github.com/yourusername/agentrade/issues"><img src="https://img.shields.io/github/issues/yourusername/agentrade?style=for-the-badge&color=red" alt="Issues"></a>
    <a href="https://opensource.org/licenses/MIT"><img src="https://img.shields.io/badge/License-MIT-success?style=for-the-badge" alt="License"></a>
  </p>

  <p>
    <em>⚠️ <b>STATUS: v0.1-Alpha (Work In Progress)</b> ⚠️<br>AgenTrade is highly experimental. The architecture is built, but we need the community's help to refine the algorithms, fix the Graph DB, and stabilize the Multi-Agent Swarm. (See <a href="#-current-state--flaws-help-wanted">Known Flaws</a> below).</em>
  </p>
</div>

<br>

<p align="center">
  <img src="dashboard.png" alt="AgenTrade Dashboard" width="850">
</p>

---

## 🌟 The Vision

Currently, the open-source algorithmic trading space is fractured:
1. **Traditional Bots (e.g., Freqtrade):** Incredible execution and backtesting, but they are highly deterministic, require complex Python strategies, and lack native, deep LLM reasoning.
2. **Academic AI Swarms (e.g., TradingAgents):** Fascinating multi-agent LLM simulations that debate trades, but they are usually just raw terminal scripts with no user interface, no multi-tenant database, and no production-ready backend.

**AgenTrade bridges this gap.** We are building a full-stack, multi-user quantitative analysis platform with a beautiful interactive dashboard, powered by a **Multi-Agent LLM Swarm** and a **Neo4j Knowledge Graph**. 

We want to give everyday users an enterprise-grade UI to visualize market data, while a swarm of specialized AI agents analyzes supply chains, reads the news, and debates quantitative factors in the background.

---

## 🚀 Core Features

### 🤖 Multi-Agent LLM Swarm (The AI Chat Bot MCP)
*   **Specialized Personas:** Instead of one generic LLM, AgenTrade spins up specialized agents (Fundamental Analysts, Technical Quants, Risk Managers, and Sentiment Analysts).
*   **Swarm Collaboration:** Agents debate and verify market signals before generating actionable insights.
*   **Interactive Chat:** Talk directly to the Swarm via the dashboard to ask for stock analysis, risk assessments, or backtest results.

### 🕸️ Causal RAG & Neo4j Knowledge Graph
*   **Entity Mapping:** We use Neo4j to map complex relationships: Supply Chains, CEO affiliations, and Macro-economic dependencies.
*   **Ripple Effect Detection:** If a major supplier halts production, the graph helps the AI deduce exactly which downstream companies will be impacted before it hits traditional news outlets.

### 📊 Quant Tools & Algorithmic Analysis
*   **Technical Pipelines:** Built-in calculators for RSI, MACD, Bollinger Bands, and more.
*   **Advanced Math:** Kalman Filters for signal processing (smoothing market noise) and Factor Modeling (Momentum, Value, Volatility).

### 📰 Market Intelligence (Python NLP)
*   **Real-time Sentiment:** A dedicated Python microservice uses `distilroberta-finetuned-financial-news-sentiment-analysis` to constantly read and score financial news.
*   **Blazing-fast NER:** Entity Extraction using `ahocorasick` and `geopy` to pinpoint exactly which companies and regions are mentioned in breaking news.

### 🔐 Multi-User Enterprise Architecture
*   **Isolated Tenancy:** Fully isolated user sessions, API keys, and portfolios backed by PostgreSQL and Redis.
*   **Watchlists:** Track custom themes and filter the market dynamically.

---

## 🏗️ System Architecture

AgenTrade is built to scale. It separates the heavy AI/NLP processing from the fast, real-time web server.

```mermaid
graph TD;
    A[Next.js Dashboard] <-->|REST / WebSockets| B(NestJS API Gateway);
    B <-->|PostgreSQL| C[(User Data / Portfolios)];
    B <-->|Redis| D[(Cache & BullMQ Tasks)];
    B <-->|Neo4j| E[(Knowledge Graph)];
    B <-->|FastAPI| F[Python NLP Service];
    F --> G[DistilRoBERTa Sentiment];
    F --> H[Ahocorasick NER];
    B <--> I[Multi-Agent Swarm (Gemini/Groq)];
```

---

## 🚧 Current State & Flaws (Help Wanted!)

We are currently in **Alpha**, and we want to be completely transparent about what is broken. **This is where we need your help!**

*   🔴 **Dysfunctional Graph Tool:** The Neo4j integration is currently buggy. The graph ingestion pipeline experiences timeouts, and the Causal RAG isn't fully flushing out multi-hop insights yet.
*   🔴 **No Live Execution:** AgenTrade **cannot trade directly** with brokers yet. It only supports backtests and a simulated paper account. A broker connector (e.g. Alpaca paper API) should go through the same risk guard in `apps/api/src/trading/risk-guard.ts`.
*   🔴 **Swarm Instability:** The multi-agent component works, but it lacks the rigorous, multi-stage reflection loops found in pure research frameworks. Prompts need heavy refinement to prevent hallucinations.
*   🔴 **Incomplete Algos:** Many of the quantitative models and technical indicators are either incomplete or haven't been rigorously stress-tested in live environments.

If you are a Node.js developer, a Python quant, or a Prompt Engineer, **we want you!** 

---

## 🛠️ Getting Started

### Prerequisites
*   [Docker Desktop](https://www.docker.com/products/docker-desktop/) (must be running)
*   [Node.js](https://nodejs.org/en/) (v18+)
*   [Python 3.11](https://www.python.org/downloads/)

### 1. Secure Your API Keys
Never commit your API keys. Copy the template and add your credentials:
```bash
cp .env.example .env
```
*Add your `GEMINI_API_KEY`, `MASSIVE_API_KEY`, etc. (Get a free Gemini key from Google AI Studio).*

**Set real passwords.** `docker compose` refuses to start until `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `NEO4J_PASSWORD` and `GRAFANA_ADMIN_PASSWORD` are set in `.env`, and `DATABASE_URL` / `REDIS_URL` must use the same passwords. Generate each with `openssl rand -hex 24`.

#### Changing the default passwords on an existing install
Database volumes keep the password they were created with. If you ran AgenTrade before with the old defaults (`agentrade_secret`, `agentrade_neo4j_secret`), either:
- keep your data and change the passwords in place, then restart:
  ```bash
  docker compose exec postgres psql -U agentrade -c "ALTER USER agentrade PASSWORD 'your-new-password';"
  docker compose exec neo4j cypher-shell -u neo4j -p agentrade_neo4j_secret "ALTER CURRENT USER SET PASSWORD FROM 'agentrade_neo4j_secret' TO 'your-new-password';"
  ```
- or start fresh with `docker compose down -v` (this deletes all stored data).

### 2. Start the Databases
AgenTrade uses Docker for PostgreSQL, Redis, and Neo4j.
```bash
docker compose up -d
```

### 3. Launch the Application
Run the startup script to boot the NestJS backend, Next.js frontend, and Python NLP service.

**Windows (PowerShell):**
```powershell
.\start-agentrade.ps1
```
**Mac/Linux:**
```bash
./start-agentrade.sh
```

### 4. Access the Dashboard
Navigate to: **[http://localhost:3000](http://localhost:3000)**

Every service listens on `127.0.0.1` only, so nothing is reachable from other devices on your network. Don't port-forward AgenTrade to the internet.

---

## 📐 Backtests, buckets and paper trading

Open these from the left rail of the dashboard.

- **Backtest** – Fetch 2–20 years of daily history (Massive, FMP or yfinance) or export it as CSV, then test MA cross, RSI reversion, news-signal follow or buy-and-hold. Orders fill at the next day's open with slippage, spread and commission. Equity is marked to market daily, and every run is compared with buy-and-hold of the same ticker and of SPY, plus a held-out final 30% of the period.
- **Buckets** – Split money into buckets (for example a core index fund, growth leaders, high-growth picks and cash) with target percentages. AgenTrade compares the plan with your Portfolio holdings, warns about single stocks above a limit, shows where new money should go to move toward target without selling, and backtests the target mix against SPY with rebalancing. The templates are educational starting points, not advice.
- **Paper Trading** – A simulated account (never a real broker). Set `TRADING_LOOP_ENABLED=true` and `TRADING_LOOP_TICKERS`. Every 15 minutes in market hours it enforces stop losses. In the last 30 minutes of each session it runs a fixed trend rule (BULL regime, stable volatility, price above the 200-day average, volume confirmation) and sizes orders through the risk limits in `.env`: position cap, risk per trade, stop loss, daily loss limit, drawdown halt, trades per day and a kill switch. No LLM makes trade decisions.

- **Signal Lab** – Tests sentiment and "hidden" cues instead of trusting them: news tone trend, news tone vs price divergence, news attention spikes, insider buying clusters, post-earnings drift, short interest pressure and dark pool share, alongside price baselines (12-1 month momentum, volume accumulation, distance from the 200-day average, short-term reversal). Each cue is scored by rank correlation with the next 5, 20 and 60 trading days' returns in excess of SPY. Its direction is chosen on the first 70% of history and it only counts as **proven** if it held up on the last 30% with a t-stat of at least 2. Events are applied the trading day after they happen, so nothing peeks at the future. Only proven cues are used anywhere else. Sentiment, insider and short data build up as the ingestion jobs run, so expect "No data" for those at first.
- **Growth candidates** – In the Signal Lab, *Rank growth candidates* replays the trend rule over 10 years of each ticker (the pre-trade gate), reads today's proven cues and momentum, and marks names eligible only if the rule held up in the held-out period and no proven cue is negative. Put eligible names in the growth bucket, within its single-stock limit.
- **Pre-trade gate** – The paper loop runs the same history check before every buy and rejects the order with the reasons if the ticker fails (`TRADING_GATE_ENABLED`, on by default). `POST /api/prices/history/download-many` fetches history for up to 50 tickers at once.

A sensible order: backtest a rule over 10+ years against SPY, paper trade it for at least 2–3 months, and only then consider small real amounts.

---

## 🗺️ Roadmap

- [ ] **Phase 1:** Stabilize Neo4j connections and refine Causal RAG prompt injection.
- [ ] **Phase 2:** Build CCXT and Alpaca connectors for live Paper Trading execution.
- [ ] **Phase 3:** Overhaul the LLM Swarm to use a strict LangGraph/CrewAI execution loop.
- [x] **Phase 4:** Backtesting engine with costs, benchmarks and historical charting on the dashboard.

---

## 🤝 Contributing

We are actively looking for maintainers and contributors! 

1. Fork the Project
2. Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3. Commit your Changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the Branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

---

## 🙏 Acknowledgements & Inspiration

This project draws architectural inspiration and borrows logic concepts from the following incredible open-source projects:

- **[TradingAgents](https://github.com/TauricResearch/TradingAgents):** Inspired our Swarm Intelligence and multi-agent debate loop architecture, specifically the persona-based prompts (Fundamentals, Market, News, and Sentiment Analysts).
- **[Vibe-Trading](https://github.com/HKUDS/Vibe-Trading):** Inspired our native financial data endpoints (Fundamentals, News, and Options Chain integrations) by demonstrating the power of comprehensive market data toolsets.
- **[Freqtrade](https://github.com/freqtrade/freqtrade):** Inspired our vision for a robust, open-source crypto trading ecosystem.

---

## ⚠️ Disclaimer

**AgenTrade is highly experimental.** Algorithmic trading involves a significant risk of financial loss. This software is provided for educational and research purposes only. **Do not use this software to trade real money.** The maintainers are not responsible for any financial losses incurred from using this platform. 
