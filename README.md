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
*   🔴 **No Live Execution:** AgenTrade **cannot trade directly** with brokers yet. It only supports dry-runs and paper trading. We need contributors to help build robust execution layers (e.g., Alpaca, CCXT connectors).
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
*Add your `GEMINI_API_KEY`, `MASSIVE_KEY`, etc. (Get a free Gemini key from Google AI Studio).*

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

---

## 🗺️ Roadmap

- [ ] **Phase 1:** Stabilize Neo4j connections and refine Causal RAG prompt injection.
- [ ] **Phase 2:** Build CCXT and Alpaca connectors for live Paper Trading execution.
- [ ] **Phase 3:** Overhaul the LLM Swarm to use a strict LangGraph/CrewAI execution loop.
- [ ] **Phase 4:** Comprehensive Backtesting engine with historical charting on the dashboard.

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
