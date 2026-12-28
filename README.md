<div align="center">
  <img src="./assets/hero-banner.svg" alt="AgenTrade — Multi-Agent Quant Platform" width="100%" />

  <br />

  <p>
    <a href="https://github.com/yourusername/agentrade/stargazers"><img src="https://img.shields.io/github/stars/yourusername/agentrade?style=for-the-badge&color=F59E0B&labelColor=0F172A" alt="Stars" /></a>
    <a href="https://github.com/yourusername/agentrade/network/members"><img src="https://img.shields.io/github/forks/yourusername/agentrade?style=for-the-badge&color=38BDF8&labelColor=0F172A" alt="Forks" /></a>
    <a href="https://github.com/yourusername/agentrade/issues"><img src="https://img.shields.io/github/issues/yourusername/agentrade?style=for-the-badge&color=818CF8&labelColor=0F172A" alt="Issues" /></a>
    <a href="https://opensource.org/licenses/MIT"><img src="https://img.shields.io/badge/License-MIT-10B981?style=for-the-badge&labelColor=0F172A" alt="License" /></a>
  </p>

  <p>
    <strong>Enterprise trading dashboards meet multi-agent LLM reasoning and causal knowledge graphs.</strong>
  </p>
</div>

<p align="center">
  <img src="dashboard.png" alt="AgenTrade Dashboard" width="880" />
</p>

---

## Why AgenTrade

Traditional trading bots execute well but lack reasoning; research-grade AI swarms reason well but live in raw terminal scripts. **AgenTrade unifies both** into a multi-tenant, full-stack quantitative platform—pairing an interactive Next.js workspace with specialized AI agents, live financial NLP, and a Neo4j supply-chain graph.

---

## Core Capabilities

| Module | What It Does | Stack |
| :--- | :--- | :--- |
| **Multi-Agent Swarm** | Fundamental, Technical, Risk, and Sentiment agents debate signals via an interactive MCP chat interface. | `Gemini` · `Groq` |
| **Causal Knowledge Graph** | Maps supply chains, executive networks, and macro dependencies to surface downstream ripple effects. | `Neo4j` · `Causal RAG` |
| **Quant Engine** | Signal smoothing and factor analysis via Kalman Filters, RSI, MACD, Bollinger Bands, Momentum, Value, and Volatility models. | `TypeScript` · `Python` |
| **Real-Time Market NLP** | Streams financial news sentiment scoring and ultra-fast entity/region extraction. | `FastAPI` · `DistilRoBERTa` · `Aho-Corasick` · `Geopy` |
| **Multi-Tenant Core** | Isolated user sessions, portfolios, API keys, dynamic watchlists, and background task queues. | `Next.js` · `NestJS` · `PostgreSQL` · `Redis` · `BullMQ` |

---

## Architecture

<p align="center">
  <img src="./assets/architecture-flow.svg" alt="AgenTrade System Architecture" width="100%" />
</p>

---

## Quickstart

**Prerequisites:** [Docker Desktop](https://www.docker.com/products/docker-desktop/) · [Node.js 18+](https://nodejs.org/) · [Python 3.11](https://www.python.org/downloads/)

```bash
# 1. Configure environment variables (GEMINI_API_KEY, MASSIVE_KEY, etc.)
cp .env.example .env

# 2. Boot PostgreSQL, Redis, and Neo4j
docker compose up -d

# 3. Launch Backend, Dashboard, and Python NLP Microservice
./start-agentrade.sh        # macOS / Linux
.\start-agentrade.ps1       # Windows (PowerShell)
