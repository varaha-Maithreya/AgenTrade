# AgenTrade Swarm Intelligence Environment — Setup Guide

> **Purpose**: This document contains complete instructions for recreating the AgenTrade swarm intelligence development environment. Give this file to Claude Code, Copilot Chat, or any AI coding assistant as context to bootstrap the entire setup.

---

## Table of Contents
1. [Architecture Overview](#1-architecture-overview)
2. [Prerequisites](#2-prerequisites)
3. [Infrastructure Setup](#3-infrastructure-setup)
4. [MCP Server Configuration](#4-mcp-server-configuration)
5. [Agent Definitions](#5-agent-definitions)
6. [Skill Instructions](#6-skill-instructions)
7. [Swarm Orchestration Scripts](#7-swarm-orchestration-scripts)
8. [VS Code Configuration](#8-vs-code-configuration)
9. [Model Cost Routing](#9-model-cost-routing)
10. [Swarm Patterns](#10-swarm-patterns)
11. [Usage Examples](#11-usage-examples)
12. [Troubleshooting](#12-troubleshooting)

---

## 1. Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                    SWARM INTELLIGENCE LAYER                      │
│                                                                  │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────────┐  │
│  │ VS Code      │  │ GitHub CLI   │  │ Gemini CLI           │  │
│  │ Copilot Chat │  │ (gh copilot) │  │ (large context)      │  │
│  │ + Agents     │  │ FREE models  │  │ FREE tier            │  │
│  └──────┬───────┘  └──────┬───────┘  └──────────┬───────────┘  │
│         │                  │                      │              │
│         └──────────────────┼──────────────────────┘              │
│                            │                                     │
│                   ┌────────▼────────┐                            │
│                   │   MCP Server    │                            │
│                   │  (20+ tools)    │                            │
│                   └────────┬────────┘                            │
└────────────────────────────┼────────────────────────────────────┘
                             │
┌────────────────────────────┼────────────────────────────────────┐
│                    AGENTRADE PLATFORM                            │
│                                                                  │
│  ┌──────────┐  ┌──────────┐  ┌─────────┐  ┌─────────────────┐  │
│  │ Next.js  │  │ NestJS   │  │ FastAPI  │  │ PostgreSQL 16   │  │
│  │ :3000    │  │ :3001    │  │ :8000    │  │ :5432           │  │
│  │ Frontend │  │ API      │  │ NLP/AI   │  │ + Redis :6379   │  │
│  └──────────┘  └──────────┘  └─────────┘  └─────────────────┘  │
│                                                                  │
│  ┌─────────────────────────────────────────────────────────────┐│
│  │                     MCP Tool Registry                        ││
│  │  search_articles | get_intelligence_report | web_search      ││
│  │  get_price | get_garch_volatility | get_kalman_trend         ││
│  │  get_regression_forecast | get_monte_carlo_stock             ││
│  │  get_hmm_regime | get_timesfm_forecast                      ││
│  │  get_quant_portfolio_risk | get_quant_correlation_matrix     ││
│  │  compare_relative_value | price_option_black_scholes         ││
│  │  get_option_implied_volatility | build_option_chain          ││
│  └─────────────────────────────────────────────────────────────┘│
└─────────────────────────────────────────────────────────────────┘
```

### How It Works
1. **VS Code Copilot Chat** connects to the AgenTrade MCP server for live market data
2. **GitHub CLI copilot** (`gh copilot`) spawns subagents on FREE (0x) models for parallel work
3. **Gemini CLI** handles large-context research tasks using Google's free tier
4. **Agent definitions** (`.github/agents/`) teach Copilot Chat domain-specific skills
5. **Skill instructions** (`.github/instructions/`) provide detailed protocols for common tasks
6. **Swarm scripts** (`scripts/swarm/`) orchestrate parallel API calls and multi-agent analysis

---

## 2. Prerequisites

### Required Software
```bash
# Node.js 20+
node --version  # v20.x or higher

# Docker + Docker Compose
docker --version
docker compose version

# GitHub CLI with Copilot extension
gh --version
gh extension list  # should show gh-copilot

# Gemini CLI (optional, for large-context research)
gemini --version  # or install via: npm install -g @anthropic-ai/gemini-cli

# Python 3.11+ (for NLP service)
python --version
```

### Required VS Code Extensions
- **GitHub Copilot** — AI coding assistant
- **GitHub Copilot Chat** — Chat interface with agent support

### Environment Variables
Create a `.env` file in the project root (or set system-wide):
```bash
# AgenTrade API
AGENTRADE_API_URL=http://localhost:3001
AGENTRADE_API_KEY=your_secure_trader_key_here

# LLM Providers
GEMINI_API_KEY=your_gemini_api_key
FMP_API_KEY=your_fmp_api_key        # Financial Modeling Prep

# GitHub (for GitHub MCP Server)
GITHUB_TOKEN=your_github_personal_access_token

# Optional: Webull (for trading)
WEBULL_APP_KEY=your_webull_key
WEBULL_APP_SECRET=your_webull_secret
```

---

## 3. Infrastructure Setup

### Start the AgenTrade Platform
```bash
# Start databases and services
docker compose up -d

# Install dependencies
cd apps/api && npm install && cd ../..
cd apps/web && npm install && cd ../..
cd apps/nlp && pip install -r requirements.txt && cd ../..

# Run database migrations
cd apps/api && npx prisma migrate deploy && cd ../..

# Start all services (in separate terminals)
cd apps/api  && npm run start:dev     # NestJS API on :3001
cd apps/web  && npm run dev           # Next.js on :3000
cd apps/nlp  && python main.py        # FastAPI NLP on :8000
```

### Verify Services
```bash
# Health check
curl http://localhost:3001/health

# Test MCP tools
curl -H "X-TRADER-KEY: your_secure_trader_key_here" \
     http://localhost:3001/prices/quote/AAPL
```

---

## 4. MCP Server Configuration

### MCP Server Architecture
The MCP server at `apps/api/src/mcp-server.ts` creates a NestJS application context (non-HTTP) and exposes all AgenTrade tools via the Model Context Protocol using stdio transport.

### VS Code MCP Configuration
File: `.vscode/mcp.json`
```json
{
  "mcpServers": {
    "agentrade": {
      "type": "streamable-http",
      "url": "http://localhost:3001/api/mcp"
    },
    "agentrade-stdio": {
      "type": "stdio",
      "command": "npx",
      "args": ["ts-node", "apps/api/src/mcp-server.ts"],
      "env": {
        "NODE_ENV": "development"
      }
    },
    "github": {
      "type": "stdio",
      "command": "docker",
      "args": [
        "run", "-i", "--rm",
        "-e", "GITHUB_PERSONAL_ACCESS_TOKEN",
        "ghcr.io/github/github-mcp-server"
      ],
      "env": {
        "GITHUB_PERSONAL_ACCESS_TOKEN": "${env:GITHUB_TOKEN}"
      }
    }
  }
}
```

### Available MCP Tools (20+)

#### Market Data
| Tool | Params | Description |
|------|--------|-------------|
| `get_price` | `ticker` | Latest stock quote |
| `search_articles` | `query`, `ticker?` | Semantic search in news DB |
| `web_search` | `query` | Live web search |
| `get_intelligence_report` | `query`, `ticker?` | Full RAG analysis |

#### Quantitative Models
| Tool | Params | Description |
|------|--------|-------------|
| `get_garch_volatility` | `ticker` | GARCH(1,1) vol clustering |
| `get_kalman_trend` | `ticker` | Kalman filter trend |
| `get_regression_forecast` | `ticker`, `lookback_days?`, `forecast_days?` | OLS regression |
| `get_monte_carlo_stock` | `ticker`, `days?`, `num_simulations?` | Monte Carlo sim |
| `get_hmm_regime` | `ticker`, `lookback_days?`, `num_states?` | HMM regime detection |
| `get_timesfm_forecast` | `ticker`, `horizon?` | TimesFM model forecast |

#### Portfolio Analytics
| Tool | Params | Description |
|------|--------|-------------|
| `get_quant_portfolio_risk` | — | Portfolio Sharpe, VaR, drawdown |
| `get_quant_correlation_matrix` | `tickers_csv` | Cross-asset correlation |
| `compare_relative_value` | `ticker1`, `ticker2` | Multi-factor comparison |

#### Options Pricing
| Tool | Params | Description |
|------|--------|-------------|
| `price_option_black_scholes` | `spot`, `strike`, `time_to_expiry`, `volatility` | BS pricing + Greeks |
| `get_option_implied_volatility` | `spot`, `strike`, `time_to_expiry`, `market_price` | IV estimation |
| `build_option_chain` | `spot`, `volatility`, `days_to_expiry_csv`, `strikes_csv` | Theoretical chain |

---

## 5. Agent Definitions

Agents are defined as `.md` files in `.github/agents/`. Copilot Chat uses the `description` field to route tasks to the right agent.

### File Format
```markdown
---
description: "When to use this agent — this is the routing signal"
tools: [read, search, edit, execute, web]
---
System prompt and instructions for the agent...
```

### Agent Catalog

#### Development Agents (Code)
| Agent | File | Model Tier | Purpose |
|-------|------|-----------|---------|
| `architect` | `architect.agent.md` | PREMIUM | System architecture, infrastructure |
| `backend-engineer` | `backend-engineer.agent.md` | STANDARD | NestJS modules, services, APIs |
| `frontend-engineer` | `frontend-engineer.agent.md` | STANDARD | Next.js, React, UI components |
| `quant-engineer` | `quant-engineer.agent.md` | STANDARD | Algorithms, scoring, statistics |
| `data-engineer` | `data-engineer.agent.md` | STANDARD | Pipelines, scrapers, ingestion |
| `code-reviewer` | `code-reviewer.agent.md` | CHEAP | Code quality, patterns |
| `security-auditor` | `security-auditor.agent.md` | PREMIUM | OWASP, vulnerabilities |
| `ui-designer` | `ui-designer.agent.md` | STANDARD | Layout, charts, visual design |

#### Trading/Analysis Agents (MCP-powered)
| Agent | File | Model Tier | Purpose |
|-------|------|-----------|---------|
| `market-researcher` | `market-researcher.agent.md` | FREE→STANDARD | Stock research, data gathering |
| `quant-analyst` | `quant-analyst.agent.md` | CHEAP | Run quant models, synthesize |
| `news-analyst` | `news-analyst.agent.md` | FREE→CHEAP | News sentiment, event analysis |
| `risk-monitor` | `risk-monitor.agent.md` | STANDARD | Portfolio risk, VaR, drawdown |
| `options-analyst` | `options-analyst.agent.md` | CHEAP | Options pricing, Greeks, strategies |
| `trader-advisor` | `trader-advisor.agent.md` | STANDARD | Trade validation, strategy review |

#### Meta/Orchestration Agents
| Agent | File | Model Tier | Purpose |
|-------|------|-----------|---------|
| `swarm-coordinator` | `swarm-coordinator.agent.md` | STANDARD | Multi-agent orchestration |
| `report-writer` | `report-writer.agent.md` | CHEAP | Format analysis into reports |
| `project-manager` | `project-manager.agent.md` | CHEAP | Task planning, prioritization |

### Creating a New Agent
```bash
# Create the file
cat > .github/agents/my-agent.agent.md << 'EOF'
---
description: "Use when [specific trigger condition]"
tools: [read, search, execute]
---
You are a [role] specializing in [domain].

## Expertise
- [Skill 1]
- [Skill 2]

## Constraints
- NEVER [anti-pattern]
- ALWAYS [required behavior]

## Output Format
[Expected output structure]
EOF
```

---

## 6. Skill Instructions

Skill instructions in `.github/instructions/` provide detailed protocols that any agent can follow.

### Available Skills
| Skill | File | Description |
|-------|------|-------------|
| Stock Analysis | `stock-analysis.instructions.md` | Complete stock analysis protocol |
| Swarm Orchestration | `swarm-orchestration.instructions.md` | Multi-agent coordination patterns |
| MCP Tools | `mcp-tools.instructions.md` | Full MCP tool reference + patterns |
| Cost Routing | `cost-routing.instructions.md` | Model tier selection guide |

---

## 7. Swarm Orchestration Scripts

Located in `scripts/swarm/`. These scripts orchestrate parallel API calls and multi-agent analysis patterns.

### Available Scripts

#### `Analyze-Stock.ps1` (Windows) / `analyze-stock.sh` (Unix)
Full parallel stock analysis swarm.
```powershell
# Analyze a single stock with all quant models in parallel
.\scripts\swarm\Analyze-Stock.ps1 -Ticker NVDA
```
**Swarm pattern**: 7 parallel API agents → synthesis via Gemini LLM

#### `Portfolio-Risk.ps1`
Portfolio-wide risk analysis.
```powershell
# Analyze portfolio risk across multiple tickers
.\scripts\swarm\Portfolio-Risk.ps1 -Tickers "AAPL,MSFT,NVDA,GOOGL,AMZN"
```
**Swarm pattern**: Per-ticker GARCH + portfolio-level risk + correlation matrix

#### `Consensus-Analysis.ps1`
Multi-perspective consensus voting.
```powershell
# 3 independent analysts vote on a ticker
.\scripts\swarm\Consensus-Analysis.ps1 -Ticker TSLA
```
**Swarm pattern**: 3 agents (technical, fundamental, risk) analyze independently, results compared

#### `Market-Scanner.ps1`
Rapid multi-ticker screening.
```powershell
# Scan 8 tickers for regime + volatility signals
.\scripts\swarm\Market-Scanner.ps1 -Tickers "AAPL,MSFT,NVDA,GOOGL,AMZN,META,TSLA,AMD"
```
**Swarm pattern**: Parallel HMM regime + GARCH vol for each ticker

---

## 8. VS Code Configuration

### `.vscode/settings.json`
```json
{
  "chat.agent.enabled": true,
  "chat.agent.maxTurns": 25,
  "github.copilot.chat.agent.thinkingTool": true,
  "github.copilot.chat.agent.runTasks": true,
  "github.copilot.chat.search.semanticTextResults": "enabled",
  "github.copilot.chat.codeGeneration.useReferencedFiles": true,
  "github.copilot.referencedFiles.enabled": true
}
```

### `.github/copilot-instructions.md`
The workspace-level instructions file configures:
- Project architecture overview
- Model cost tiers and routing rules
- Swarm patterns (parallel research, hierarchical, consensus, progressive)
- MCP tool reference
- Coding standards and conventions
- Thinking modes (low → high → ultrathink)

---

## 9. Model Cost Routing

### The Golden Rule
> **Always use the cheapest model that can handle the task.**

### Tier Decision Matrix

```
Task received
    │
    ├── Is it a search, grep, file read, format, or simple edit?
    │   └── YES → FREE tier (GPT-4.1 or GPT-5 mini) — $0 cost
    │
    ├── Does it need moderate reasoning (review, tests, data transforms)?
    │   └── YES → CHEAP tier (Claude Haiku 4.5 or GPT-5.4 mini) — 0.33x
    │
    ├── Does it need complex reasoning (features, refactoring, multi-file)?
    │   └── YES → STANDARD tier (Claude Sonnet 4 or GPT-5.4) — 1x
    │
    └── Is it architecture, security, or critical debugging?
        └── YES → PREMIUM tier (Claude Opus 4.6) — 3x — use "ultrathink"
```

### CLI Model Routing
```bash
# FREE tier (0x cost)
gh copilot suggest --model gpt-4.1 "list all NestJS modules in apps/api/src/"
gh copilot explain --model "GPT-5 mini" "what does this function do"

# CHEAP tier (0.33x)
gh copilot suggest --model "Claude Haiku 4.5" "review this code for bugs"

# STANDARD tier (1x)
gh copilot suggest --model "Claude Sonnet 4" "implement the portfolio optimization service"

# PREMIUM tier (3x) — use sparingly
gh copilot suggest --model "Claude Opus 4.6" "ultrathink: design the real-time data pipeline"
```

---

## 10. Swarm Patterns

### Pattern 1: Parallel Research Swarm
**Use for**: Comprehensive stock/market analysis
```
┌──────────────────────────────────────────────┐
│              SWARM COORDINATOR               │
│         (decomposes the task)                │
└──────┬───────┬───────┬───────┬───────────────┘
       │       │       │       │
   ┌───▼──┐ ┌─▼──┐ ┌──▼──┐ ┌─▼────┐
   │Price │ │News│ │Quant│ │Risk  │
   │Agent │ │Agent│ │Agent│ │Agent │
   │(FREE)│ │(FREE)│ │(CHEAP)│ │(STD) │
   └───┬──┘ └─┬──┘ └──┬──┘ └─┬────┘
       │       │       │       │
       └───────┴───────┴───────┘
                   │
           ┌───────▼───────┐
           │  SYNTHESIZER  │
           │  (STANDARD)   │
           └───────────────┘
```

### Pattern 2: Hierarchical Execution
**Use for**: Large development tasks
```
┌─────────────────────────┐
│      ARCHITECT          │
│      (PREMIUM)          │
│   Plans the approach    │
└────────┬────────────────┘
         │ Subtasks
    ┌────┼────────┐
    │    │        │
┌───▼──┐ ┌▼────┐ ┌▼──────┐
│Backend│ │Front│ │Quant  │
│(STD)  │ │(STD)│ │(STD)  │
└───┬──┘ └┬────┘ └┬──────┘
    │      │       │
┌───▼──┐ ┌▼────┐ ┌▼──────┐
│Review│ │Review│ │Review │
│(CHEAP)│ │(CHEAP)│ │(CHEAP)│
└──────┘ └─────┘ └───────┘
```

### Pattern 3: Consensus Voting
**Use for**: Critical investment decisions
```
Same question → 3 different agents (different models)
         │              │              │
    ┌────▼───┐    ┌────▼───┐    ┌────▼───┐
    │Technical│    │Fundament│    │  Risk  │
    │ Agent   │    │ Agent   │    │ Agent  │
    └────┬───┘    └────┬───┘    └────┬───┘
         │              │              │
    STRONG BUY      BUY           HOLD
         │              │              │
         └──────────────┼──────────────┘
                        │
              ┌─────────▼─────────┐
              │  Consensus: BUY   │
              │  (2/3 bullish)    │
              │  Dissent noted    │
              └───────────────────┘
```

### Pattern 4: Progressive Refinement
**Use for**: Report generation, documentation
```
Step 1: FREE tier → Generate initial draft (GPT-4.1)
Step 2: CHEAP tier → Review and fill gaps (Haiku 4.5)
Step 3: STANDARD tier → Polish and finalize (Sonnet 4)
```

### Pattern 5: MiroFish-Style Simulation
**Use for**: Scenario analysis ("what if" predictions)
```
1. SEED EXTRACTION: Gather market data via MCP tools
2. AGENT CONSTRUCTION: Create market participant personas
3. SIMULATION: Run Monte Carlo with multiple scenarios
4. REPORT GENERATION: Synthesize findings
5. DEEP INTERACTION: Chat with the analysis results
```

---

## 11. Usage Examples

### Example 1: Quick Stock Check (in Copilot Chat)
```
@workspace Use the market-researcher agent to get a quick analysis of NVDA
```

### Example 2: Full Quant Analysis (in Copilot Chat)
```
@workspace Use the quant-analyst agent to run all quantitative models on AAPL 
and give me a comprehensive report with model agreement/disagreement
```

### Example 3: Portfolio Risk (PowerShell)
```powershell
.\scripts\swarm\Portfolio-Risk.ps1 -Tickers "AAPL,MSFT,NVDA,GOOGL,AMZN"
```

### Example 4: Consensus Vote (PowerShell)
```powershell
.\scripts\swarm\Consensus-Analysis.ps1 -Ticker TSLA
```

### Example 5: Market Scan (PowerShell)
```powershell
.\scripts\swarm\Market-Scanner.ps1 -Tickers "AAPL,MSFT,NVDA,GOOGL,AMZN,META,TSLA,AMD,CRM,NFLX"
```

### Example 6: Development Task (in Copilot Chat)
```
@workspace Think hard about adding a new momentum indicator to the technical 
analysis module. Use the architect agent to plan, then the backend-engineer 
to implement, and the code-reviewer to verify.
```

### Example 7: Ultrathink Architecture (in Copilot Chat)
```
@workspace Ultrathink: Design a real-time WebSocket price streaming system 
that handles 1000+ tickers with sub-second latency. Use the architect agent.
```

---

## 12. Troubleshooting

### MCP Server Not Connecting
```bash
# Test the stdio MCP server directly
echo '{"jsonrpc":"2.0","method":"initialize","params":{"capabilities":{}},"id":1}' | \
  npx ts-node apps/api/src/mcp-server.ts

# Test the HTTP MCP endpoint
curl http://localhost:3001/api/mcp
```

### Agent Not Being Selected
- Check the `description` field in the agent `.md` file
- The description is the routing signal — make it specific about WHEN to use the agent
- Copilot Chat matches user intent against agent descriptions

### Model Tier Selection
- If you're burning through API credits, check that FREE-tier tasks aren't being routed to PREMIUM
- Use `gh copilot suggest --model gpt-4.1` explicitly for simple tasks
- Review the cost routing guide in `.github/instructions/cost-routing.instructions.md`

### Docker Services Down
```bash
docker compose ps          # Check service status
docker compose logs api    # Check API logs
docker compose up -d       # Restart all services
```

### Database Issues
```bash
cd apps/api
npx prisma migrate deploy  # Apply pending migrations
npx prisma studio          # Open database GUI
```

---

## File Structure Summary

```
AgenTrade/
├── .github/
│   ├── copilot-instructions.md          ← Workspace-level AI instructions
│   ├── agents/                          ← Agent definitions (17 agents)
│   │   ├── architect.agent.md           ← System architecture (PREMIUM)
│   │   ├── backend-engineer.agent.md    ← NestJS development (STANDARD)
│   │   ├── frontend-engineer.agent.md   ← React/Next.js (STANDARD)
│   │   ├── quant-engineer.agent.md      ← Algorithms/scoring (STANDARD)
│   │   ├── data-engineer.agent.md       ← Data pipelines (STANDARD)
│   │   ├── code-reviewer.agent.md       ← Code quality (CHEAP)
│   │   ├── security-auditor.agent.md    ← Security (PREMIUM)
│   │   ├── ui-designer.agent.md         ← Visual design (STANDARD)
│   │   ├── trader-advisor.agent.md      ← Trading expertise (STANDARD)
│   │   ├── project-manager.agent.md     ← Task planning (CHEAP)
│   │   ├── market-researcher.agent.md   ← MCP: stock research (FREE→STD)
│   │   ├── quant-analyst.agent.md       ← MCP: quant models (CHEAP)
│   │   ├── news-analyst.agent.md        ← MCP: news sentiment (FREE→CHEAP)
│   │   ├── risk-monitor.agent.md        ← MCP: portfolio risk (STANDARD)
│   │   ├── options-analyst.agent.md     ← MCP: options pricing (CHEAP)
│   │   ├── swarm-coordinator.agent.md   ← Meta: orchestration (STANDARD)
│   │   └── report-writer.agent.md       ← Meta: report formatting (CHEAP)
│   └── instructions/                    ← Skill instruction files
│       ├── stock-analysis.instructions.md
│       ├── swarm-orchestration.instructions.md
│       ├── mcp-tools.instructions.md
│       └── cost-routing.instructions.md
├── .vscode/
│   ├── mcp.json                         ← MCP server connections
│   └── settings.json                    ← VS Code Copilot settings
├── scripts/swarm/                       ← CLI swarm orchestration
│   ├── Analyze-Stock.ps1                ← Full stock analysis swarm
│   ├── analyze-stock.sh                 ← Unix version
│   ├── Portfolio-Risk.ps1               ← Portfolio risk swarm
│   ├── Consensus-Analysis.ps1           ← Multi-model voting
│   └── Market-Scanner.ps1              ← Rapid multi-ticker scan
├── apps/
│   ├── api/src/mcp-server.ts           ← MCP server (stdio transport)
│   ├── api/src/chat/chat.service.ts    ← Tool registry (20+ tools)
│   ├── web/                            ← Next.js frontend
│   └── nlp/                            ← Python NLP service
└── SWARM-SETUP.md                      ← This file
```

---

## Quick Start Checklist

- [ ] Docker running (`docker compose up -d`)
- [ ] NestJS API running on :3001
- [ ] Next.js frontend running on :3000
- [ ] Python NLP service running on :8000
- [ ] VS Code extensions: GitHub Copilot + Copilot Chat
- [ ] `.vscode/mcp.json` configured with AgenTrade MCP server
- [ ] Agent files in `.github/agents/` (17 agents)
- [ ] Instruction files in `.github/instructions/` (4 skills)
- [ ] Environment variables set (GEMINI_API_KEY, FMP_API_KEY)
- [ ] Test: Ask Copilot Chat `@workspace analyze AAPL using the quant-analyst agent`
- [ ] Test: Run `.\scripts\swarm\Market-Scanner.ps1`

---

*Generated for AgenTrade Swarm Intelligence Environment*
