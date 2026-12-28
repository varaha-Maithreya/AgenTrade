# AgenTrade — Complete Reference Guide

> Personal market intelligence dashboard. AI-powered news sentiment, technical analysis, multi-factor scoring, and causal chain reasoning.

---

## Table of Contents

1. [Starting the system](#starting-the-system)
2. [System architecture](#system-architecture)
3. [How to add companies and sectors](#how-to-add-companies-and-sectors)
4. [How to use each page](#how-to-use-each-page)
5. [Understanding the signal score](#understanding-the-signal-score)
6. [Understanding the multi-factor score](#understanding-the-multi-factor-score)
7. [How to use Macro Intel](#how-to-use-macro-intel)
8. [Manual triggers](#manual-triggers)
9. [API reference](#api-reference)
10. [Troubleshooting](#troubleshooting)
11. [Environment variables](#environment-variables)

---

## Starting the system

### One-click startup

```bash
bash ~/Documents/agentrade/start-agentrade.sh
```

This automatically starts Docker, PostgreSQL, Redis, Python NLP service, NestJS backend, and Next.js frontend — then opens your browser.

### Manual startup (if script fails)

Open 4 Terminal tabs:

**Tab 1 — Docker containers:**
```bash
cd ~/Documents/agentrade
docker compose up -d
```

**Tab 2 — Python NLP service (FinBERT):**
```bash
cd ~/Documents/agentrade/apps/nlp
source venv/bin/activate
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```
Wait for: `FinBERT loaded successfully`

**Tab 3 — NestJS backend:**
```bash
cd ~/Documents/agentrade/apps/api
npm run start:dev
```
Wait for: `AgenTrade API running on http://localhost:3001`

**Tab 4 — Next.js frontend:**
```bash
cd ~/Documents/agentrade/apps/web
npm run dev
```
Wait for: `Local: http://localhost:3000`

### Services and ports

| Service | Port | What it does |
|---|---|---|
| Next.js dashboard | 3000 | The visual interface you use |
| NestJS backend | 3001 | Business logic and REST API |
| Python NLP service | 8000 | FinBERT sentiment + entity recognition |
| PostgreSQL | 5432 | Permanent data storage |
| Redis | 6379 | Queue jobs + deduplication cache |

### Verify everything is running

```bash
docker ps                                    # should show postgres + redis Up
curl http://localhost:8000/health            # should return {"status":"healthy"}
curl http://localhost:3001/api/overview      # should return JSON with sector data
```

---

## System architecture

```
World news (NewsAPI + Finnhub)
        ↓ every 5 minutes
Ingestion service — fetch, deduplicate (Redis SHA-256), track velocity
        ↓
PostgreSQL Article table (isProcessed: false)
        ↓
BullMQ queue (jobs stored in Redis)
        ↓
Worker calls Python :8000/analyze
        ↓
FinBERT sentiment + spaCy NER + keyword classifier
        ↓
Signal scoring formula (deterministic math, never AI)
        ↓
Signal + Alert saved to PostgreSQL
        ↓
REST API serves data to Next.js dashboard
```

### Key design decisions

- **Signal scores are always math** — never AI-generated numbers. Every score can be fully explained by its 5 components.
- **Deduplication** — the same article from 20 different websites is processed exactly once. Redis stores SHA-256 hashes for 24 hours.
- **Queue-based processing** — articles process one at a time via BullMQ. If the Python service goes down, jobs wait in Redis and resume automatically.
- **Separation of concerns** — Python does AI inference only. NestJS does all business logic. Next.js does display only.

---

## How to add companies and sectors

### Way 1 — Add companies to existing sector (permanent)

Open `apps/api/src/config/seed-extra-companies.ts` and add your ticker to the right sector:

```typescript
'technology': [
  // existing entries...
  { ticker: 'SMCI', name: 'Super Micro Computer', country: 'US', exchange: 'NASDAQ' },
  { ticker: 'VRT',  name: 'Vertiv Holdings',       country: 'US', exchange: 'NYSE'   },
],
```

Then run:

```bash
cd ~/Documents/agentrade/apps/api
./node_modules/.bin/ts-node src/config/seed-extra-companies.ts
```

The script skips tickers that already exist — safe to run multiple times. New companies are tracked on the next 5-minute ingestion cycle automatically.

### Way 2 — Add a personal research pick via API (no code needed)

Use this for stocks you are researching personally — your "shovel sellers", contrarian plays, etc.

```bash
# First create a theme (optional but recommended)
curl -X POST http://localhost:3001/api/watchlist/themes \
  -H "Content-Type: application/json" \
  -d '{"name": "AI Infrastructure", "description": "Picks and shovels of the AI boom", "emoji": "🔧"}'

# Then add a company to that theme
curl -X POST http://localhost:3001/api/watchlist/companies \
  -H "Content-Type: application/json" \
  -d '{
    "ticker": "SMCI",
    "name": "Super Micro Computer",
    "thesis": "Builds the servers that house Nvidia chips — AI capex flows through here",
    "themeId": "paste-theme-id-from-above-response"
  }'
```

No restart needed. The ingestion pipeline starts tracking the new ticker on the next cycle.

### Way 3 — Add a completely new sector

Open `apps/api/src/config/sectors.seed.ts` and add a new sector object:

```typescript
{
  name: 'AI Infrastructure', slug: 'ai_infrastructure',
  description: 'Data centers, cooling, power, and AI hardware enablers',
  companies: [
    { ticker: 'VRT',  name: 'Vertiv Holdings',      country: 'US', exchange: 'NYSE'   },
    { ticker: 'SMCI', name: 'Super Micro Computer', country: 'US', exchange: 'NASDAQ' },
    { ticker: 'CEG',  name: 'Constellation Energy', country: 'US', exchange: 'NASDAQ' },
    { ticker: 'VST',  name: 'Vistra Corporation',   country: 'US', exchange: 'NYSE'   },
    { ticker: 'EQIX', name: 'Equinix Inc',          country: 'US', exchange: 'NASDAQ' },
  ],
},
```

Then run the seed script — it creates the new sector and all its companies.

### Way 4 — Remove a company (soft delete)

Open Prisma Studio:

```bash
cd ~/Documents/agentrade/apps/api
./node_modules/.bin/prisma studio
```

Go to the `Company` table, find the ticker, set `isActive` to `false`. The company will stop being tracked on the next ingestion cycle. No data is deleted.

### Sector slugs reference

| Sector | Slug to use in seed script |
|---|---|
| Technology | `technology` |
| Energy | `energy` |
| Healthcare | `healthcare` |
| Defense & Aerospace | `defense` |
| Food & Agriculture | `food_agriculture` |
| Finance & Banking | `finance` |
| Shipping & Logistics | `shipping` |
| Manufacturing & Industrials | `manufacturing` |
| Water & Environment | `water_environment` |
| Resources & Mining | `resources` |
| Consumer & Retail | `consumer` |

---

## How to use each page

### Market overview (`/overview`)

The main dashboard. Loads automatically every 30 seconds.

- **Global sentiment score** — weighted average of all signals from the last 24 hours. Above 60 = bullish market. Below 40 = bearish.
- **Articles today** — total articles fetched and stored. A healthy day is 300-600.
- **Macro events** — articles classified as high or critical severity. Zero is normal on quiet days.
- **New suggestions** — signals that scored above 75 in the last 24 hours.
- **Sector heatmap** — click any sector tile to see the top 15 companies inside it ranked by today's signal score.
- **Recent alerts** — signals that crossed the 75 threshold. Click "mark read" to dismiss.

### My portfolio (`/portfolio`)

Track your actual holdings and see how today's signals affect them.

- Add a holding with ticker, weight percentage, number of shares, and average cost.
- **Portfolio net score** — your holdings weighted by position size. If NVDA is 20% of your portfolio and has a signal score of 81, it contributes `81 × 0.20 = 16.2` to your total.
- Weight does not need to add up to 100% — it is used as a relative measure.

### Discover stocks (`/discover`)

All 11 sectors expanded with up to 15 companies each, ranked by today's signal score.

- Filter by **Bullish** or **Bearish** to focus on sectors with directional signals.
- Click any sector header to expand it and see ranked companies.
- Click **analyse** on any company to open the full 5-factor analysis panel.
- Click **+ add** to instantly add a company to your portfolio with a 5% default weight.

### Signals & alerts (`/signals`)

Two tabs:

**Alerts tab** — signals that scored above 75. These are the most important events. Each alert links to the article that triggered it.

**All signals tab** — every signal generated in the last 24 hours. Filter by label: STRONG_BUY, BUY, WATCH, SELL, STRONG_SELL. Each signal shows the source article.

### News feed (`/news`)

Raw article feed filtered to your company universe. Articles arrive every 5 minutes.

- Filter by ticker (e.g. type `NVDA`) to see only articles about that company.
- Toggle **Macro events** to show only high-severity articles.
- Articles with a known event type show a coloured chip (e.g. `earnings beat`, `shipping disruption`).
- Articles with a sentiment label show `positive`, `negative`, or `neutral`.
- Click any article title to open the original source.
- Articles with an **analyse →** button can be sent directly to Macro Intel for causal chain analysis.

### Macro intel (`/macro`)

Claude AI causal chain analysis. Use this when a significant macro event occurs.

See the [How to use Macro Intel](#how-to-use-macro-intel) section below.

---

## Understanding the signal score

Every signal score is pure deterministic math. No AI generates the number — Claude is only used for causal chain reasoning on the Macro Intel page.

### Formula

```
score = (sentiment  × 0.35)
      + (relevance  × 0.20)
      + (sourceTrust× 0.20)
      + (novelty    × 0.15)
      + (velocity   × 0.10)

→ multiply by 100 → round to integer → 0 to 100
```

### What each component means

| Component | Weight | What it measures |
|---|---|---|
| Sentiment | 35% | FinBERT's reading of the article tone. Positive news → higher score. |
| Relevance | 20% | How directly the article is about the company. In headline + mentioned 5 times = near 1.0 |
| Source trust | 20% | Reuters gets 0.92, Yahoo gets 0.70. Improves over time for sources whose signals prove correct. |
| Novelty | 15% | Is this new information? First article about an event scores higher. |
| Velocity | 10% | How many sources covered this story within 2 hours. 10+ sources = max score. |

### Labels

| Score | Label | Meaning |
|---|---|---|
| 80–100 | STRONG BUY | High conviction bullish signal across multiple factors |
| 65–79 | BUY | Moderately bullish, good signal quality |
| 45–64 | WATCH | Neutral or conflicting signals — monitor, do not act |
| 35–44 | SELL | Moderately bearish signal |
| 0–34 | STRONG SELL | High conviction bearish signal |

### What the score is NOT

- It is not a price prediction
- It is not a recommendation to buy or sell
- It does not account for your risk tolerance or investment horizon
- A STRONG BUY signal on an already overvalued stock is less useful than the same signal on a fairly valued one — which is why the multi-factor score exists

---

## Understanding the multi-factor score

The multi-factor score combines news sentiment with technical analysis and valuation. It is the highest-quality signal in the system because multiple independent factors must agree.

### Formula

```
finalScore = (newsScore      × 0.30)
           + (technicalScore × 0.25)
           + (volumeScore    × 0.15)
           + (candleScore    × 0.15)
           + (valuationScore × 0.15)
```

### The 5 factors explained

**1. News score (30%)** — the signal score from the news pipeline above. High sentiment + relevant articles = high news score.

**2. Technical score (25%)** — computed from 30 days of price history:
- RSI below 30 = oversold = bullish (+20 points)
- RSI above 70 = overbought = bearish (-20 points)
- MACD histogram positive = bullish momentum (+15 points)
- Price above SMA20 = uptrend (+5 points)
- Price above SMA50 = medium-term uptrend (+5 points)

**3. Volume score (15%)** — volume confirms or denies the price move:
- Price up + 2x normal volume = strong confirmation = 85
- Price up + low volume = weak move = 50
- Price down + 2x normal volume = serious selling = 20

**4. Candlestick score (15%)** — daily candlestick pattern:
- Bullish pattern (hammer, engulfing bull, three white soldiers) = 75
- Bearish pattern (shooting star, engulfing bear) = 25
- No pattern = 50

**5. Valuation score (15%)** — P/E ratio vs sector peers:
- 30% cheaper than sector average = +25 points
- 50% more expensive than sector average = -25 points
- Strong revenue growth (>20% YoY) = +15 points

### How to read the conflict warning

When factors disagree, the system flags it. The most important conflicts are:

- **"News bullish but RSI overbought"** — the news is good but the stock may have already priced it in. Wait for a pullback before acting.
- **"News bearish but RSI oversold"** — possible reversal coming. The selling may be overdone.
- **"Bullish signal but P/E 50% above sector"** — you are paying a large premium. The signal is real but the margin of safety is thin.

These conflicts are often the most valuable outputs in the system. A clean signal with no conflicts and all 5 factors agreeing is the highest conviction setup.

---

## How to use Macro Intel

Use this page when a significant macro event occurs that could affect multiple sectors simultaneously — wars, Fed decisions, trade restrictions, commodity supply shocks, pandemics.

### Step 1 — Identify the event

Either:
- Click **analyse →** on an article in the News feed page — it pre-fills the form automatically
- Click an event from the **From your news feed** section on the Macro Intel page
- Type the event headline manually if you heard about it elsewhere

### Step 2 — Select the event type

Choose the closest matching type. This determines which sectors the industry graph considers affected:

| Event type | Directly affected sectors |
|---|---|
| shipping_disruption | Shipping, Food, Energy, Consumer |
| rate_hike | Finance, Real estate, Consumer |
| rate_cut | Finance, Technology, Consumer |
| trade_war | Technology, Manufacturing, Resources |
| energy_crisis | Energy, Manufacturing, Consumer, Shipping |
| geopolitical_tension | Defense, Energy, Shipping, Resources |
| sanctions | Energy, Finance, Resources, Technology |
| supply_shortage | Manufacturing, Technology, Food |

### Step 3 — Run the analysis

Click **Run causal chain analysis**. Claude will:
1. Read your event headline
2. Look up the industry causal graph for the event type
3. Pull today's top signals for each affected sector from your database
4. Trace the full causal chain in steps (cause → effect → timeline)
5. Score each sector as bullish, bearish, or neutral
6. Name the top company pick per sector from your live signal data
7. Check your portfolio for exposure
8. Write personalised suggestions if you have holdings

### Step 4 — Read the output

**Causal chain** — read this like a story. Step 1 causes Step 2 which causes Step 3. The timeline on each step tells you when to expect the impact (immediate = hours to days, weeks = 1-4 weeks, months = 1-3 months).

**Sector impacts** — each sector shows direction (bullish/bearish/neutral), the reasoning in plain English, the top stock pick from your signal data, and a confidence bar. Higher confidence = more of your current signals agree with the assessment.

**Portfolio exposure** — only populated if you have holdings on the Portfolio page. Shows which of your holdings are directly exposed to this event and what you might consider doing.

**Watch these tickers** — companies Claude identified as worth watching based on the causal chain. Not necessarily your 110 companies — could be companies worth adding to your watchlist.

**Key risks** — factors that could make the analysis wrong. Always read these.

### What Macro Intel is NOT

- It is not predicting the future with certainty
- It is not accounting for the full complexity of global markets
- It is a structured thinking tool to help you ask the right questions
- Your own judgment and additional research should always supplement it

---

## Manual triggers

Use these when you want to force a refresh instead of waiting for the scheduler.

```bash
# Trigger live quote refresh for all 110+ companies (~2 minutes)
curl -X POST http://localhost:3001/api/trigger/quotes

# Trigger price history fetch + technical analysis (~3 minutes)
curl -X POST http://localhost:3001/api/trigger/technical

# Trigger everything: quotes + history + technical + fundamentals + multi-factor
curl -X POST http://localhost:3001/api/trigger/full-analysis

# Scan recent articles and auto-run macro analysis on high-severity ones
curl -X POST http://localhost:3001/api/macro/auto-detect
```

### Automatic schedule

| Task | Schedule | What runs |
|---|---|---|
| News ingestion | Every 5 minutes | Fetch NewsAPI + Finnhub, deduplicate, queue for NLP |
| Live quotes | Every 5 min (market hours Mon-Fri 9am-4pm) | Finnhub price quotes for all companies |
| Price history | Daily at 6pm | Alpha Vantage 30-day OHLCV for first 24 companies |
| Technical analysis | Daily at 7pm | RSI, MACD, SMA, Bollinger, candlestick patterns |
| Fundamentals | Weekly | P/E ratio, EPS, revenue growth from Finnhub |
| Multi-factor scores | Daily at 8pm | Combine all 5 factors into final ranked scores |

---

## API reference

All endpoints are at `http://localhost:3001`.

### Overview
```
GET  /api/overview                    Global sentiment, sector heatmap, alerts
GET  /api/overview/sector/:slug       Top 15 companies for one sector
```

### Signals
```
GET  /api/signals                     All signals (last 24h)
GET  /api/signals?ticker=NVDA         Filter by ticker
GET  /api/signals?label=STRONG_BUY    Filter by label
GET  /api/signals/alerts              All alerts
GET  /api/signals/alerts?unread=true  Unread alerts only
PATCH /api/signals/alerts/:id/read    Mark one alert read
PATCH /api/signals/alerts/read-all    Mark all alerts read
```

### Portfolio
```
GET    /api/portfolio                 All holdings with company data
GET    /api/portfolio/impact          Weighted net score across holdings
POST   /api/portfolio                 Add holding {ticker, weight, quantity?, avgCost?}
DELETE /api/portfolio/:ticker         Remove holding
```

### News
```
GET /api/news                         Article feed (last 30)
GET /api/news?ticker=NVDA             Filter by ticker
GET /api/news?macroOnly=true          High-severity articles only
GET /api/news?eventType=earnings_beat Filter by event type
GET /api/news/:id                     Single article with full data
```

### Analysis
```
GET  /api/analysis/:ticker            Full 5-factor analysis for one stock
GET  /api/analysis/top/multifactor    Top 20 stocks by multi-factor score today
POST /api/trigger/quotes              Manual quote refresh
POST /api/trigger/technical           Manual history + technical analysis
POST /api/trigger/full-analysis       Run the full analysis pipeline
```

### Watchlist
```
GET    /api/watchlist                 All themes with companies
GET    /api/watchlist/signals         Signals for watchlist companies
POST   /api/watchlist/themes          Create theme {name, description?, emoji?}
DELETE /api/watchlist/themes/:id      Archive a theme
POST   /api/watchlist/companies       Add company {ticker, name, themeId?, thesis?}
DELETE /api/watchlist/companies/:ticker  Deactivate a company
```

### Macro Intel
```
GET  /api/macro/analyses              Recent causal chain analyses
POST /api/macro/analyze               Run analysis {title, eventType, severity}
POST /api/macro/auto-detect           Auto-detect and analyze high-severity articles
```

---

## Troubleshooting

### Dashboard shows "Cannot connect to backend"
NestJS is not running. Start it: `cd apps/api && npm run start:dev`
Also check Docker is running: `docker ps`

### Signals all show score 50, no alerts
Python NLP service is not running. Start it:
```bash
cd apps/api/apps/nlp && source venv/bin/activate
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

### 429 errors in NestJS terminal for quotes
Finnhub rate limit hit. The delay between requests should be 1200ms. Check `apps/api/src/prices/price.service.ts` — find `setTimeout(r, 100)` and change to `setTimeout(r, 1200)`.

### Prisma migration fails with "url not supported"
You are using Prisma 7 instead of Prisma 5. Always use the local binary:
```bash
./node_modules/.bin/prisma migrate dev --name your_migration_name
```

### "Cannot GET /api/..." — 404 on all routes
The new modules are not registered in `app.module.ts`. Check that all modules are imported and listed in the `imports` array.

### Docker containers not starting
```bash
cd ~/Documents/agentrade
docker compose down
docker compose up -d
```

### Database out of sync with schema
```bash
cd ~/Documents/agentrade/apps/api
./node_modules/.bin/prisma migrate dev
```

### Prisma Studio won't open
```bash
cd ~/Documents/agentrade/apps/api
./node_modules/.bin/prisma studio
```

---

## Environment variables

All environment variables live in two files that must both exist:
- `~/Documents/agentrade/.env`
- `~/Documents/agentrade/apps/api/.env` (copy of the root .env)

If `apps/api/.env` is missing:
```bash
cp ~/Documents/agentrade/.env ~/Documents/agentrade/apps/api/.env
```

### Required variables

```env
# Database
DATABASE_URL=postgresql://agentrade:<POSTGRES_PASSWORD>@localhost:5432/agentrade

# Redis
REDIS_URL=redis://localhost:6379

# News APIs (free tier)
NEWSAPI_KEY=your_newsapi_key        # newsapi.org
FINNHUB_KEY=your_finnhub_key        # finnhub.io

# Price history (free tier — 25 requests/day)
ALPHAVANTAGE_KEY=your_key           # alphavantage.co

# AI reasoning
ANTHROPIC_API_KEY=your_key          # console.anthropic.com

# NLP service
NLP_SERVICE_URL=http://localhost:8000

# Server port
API_PORT=3001
```

### Getting free API keys

| Service | URL | Free tier limit |
|---|---|---|
| NewsAPI | newsapi.org/register | 100 requests/day |
| Finnhub | finnhub.io/register | 60 requests/minute |
| Alpha Vantage | alphavantage.co/support | 25 requests/day |
| Anthropic | console.anthropic.com | Pay per use (~$0.003/analysis) |

---

## File structure reference

```
agentrade/
├── start-agentrade.sh              ← one-click startup script
├── docker-compose.yml              ← PostgreSQL + Redis containers
├── .env                            ← all API keys and config
└── apps/
    ├── api/                        ← NestJS backend
    │   ├── prisma/
    │   │   └── schema.prisma       ← database table definitions
    │   └── src/
    │       ├── config/
    │       │   ├── sectors.seed.ts           ← default 11 sectors + companies
    │       │   ├── seed-extra-companies.ts   ← add more companies here
    │       │   └── industry-graph.ts         ← macro event causal graph
    │       ├── ingestion/          ← news fetching + deduplication + queue
    │       ├── signals/scoring/
    │       │   └── formula.ts      ← THE scoring formula (edit weights here)
    │       ├── prices/             ← live quotes + price history
    │       ├── technical/          ← RSI, MACD, candlestick analysis
    │       ├── fundamentals/       ← P/E ratio + valuation data
    │       ├── multifactor/        ← combines all 5 factors into final score
    │       ├── causal/             ← Claude AI macro event analysis
    │       ├── overview/           ← /api/overview endpoints
    │       ├── signals/            ← /api/signals endpoints
    │       ├── portfolio/          ← /api/portfolio endpoints
    │       ├── news/               ← /api/news endpoints
    │       ├── watchlist/          ← /api/watchlist endpoints
    │       └── analysis/           ← /api/analysis endpoints
    ├── nlp/                        ← Python FinBERT service
    │   └── services/
    │       ├── sentiment.py        ← FinBERT model
    │       ├── ner.py              ← company name recognition
    │       └── classifier.py       ← event type detection
    └── web/                        ← Next.js frontend
        ├── app/
        │   ├── overview/page.tsx   ← market overview dashboard
        │   ├── portfolio/page.tsx  ← portfolio tracker
        │   ├── discover/page.tsx   ← sector explorer
        │   ├── signals/page.tsx    ← signals + alerts feed
        │   ├── news/page.tsx       ← article feed
        │   └── macro/page.tsx      ← Claude AI macro analysis
        ├── components/
        │   ├── Sidebar.tsx
        │   ├── StockAnalysisPanel.tsx
        │   ├── SectorHeatmap.tsx
        │   ├── AlertFeed.tsx
        │   ├── MetricCard.tsx
        │   └── SignalBadge.tsx
        └── lib/
            └── api.ts              ← all API calls live here
```

---

*AgenTrade is a personal research tool. Nothing in this system constitutes financial advice. All signals, scores, and analyses are informational only. Always do your own research before making any investment decisions.*
