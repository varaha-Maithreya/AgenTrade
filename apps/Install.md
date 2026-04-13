cat > ~/Documents/agentrade/INSTALL.md << 'EOF'
# AgenTrade — Installation Guide

## Prerequisites

Install these before starting:

### 1. Homebrew (Mac only)
```bash
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

### 2. Required tools
```bash
brew install node python@3.11 git
```

### 3. Docker Desktop
Download from https://docker.com/products/docker-desktop  
Start Docker Desktop and wait for it to show "Running" before continuing.

---

## Installation Steps

### Step 1 — Clone the repo
```bash
git clone https://github.com/YOUR_USERNAME/agentrade.git
cd agentrade
```

### Step 2 — Set up environment variables
```bash
cp .env.example .env
```
Open `.env` and fill in your API keys:
- `NEWSAPI_KEY` — free at newsapi.org (100 requests/day)
- `FMP_KEY` — Starter plan at financialmodelingprep.com (~$22/month)
- `ANTHROPIC_API_KEY` — pay per use at console.anthropic.com

Then copy to the API folder:
```bash
cp .env apps/api/.env
```

### Step 3 — Start Docker (PostgreSQL + Redis)
```bash
docker compose up -d

# Verify both containers are running
docker ps
```
You should see `agentrade_postgres` and `agentrade_redis` with status "Up".

### Step 4 — Set up Python NLP service
```bash
cd apps/nlp

# Create virtual environment — must use Python 3.11
python3.11 -m venv venv
source venv/bin/activate

# Install dependencies
pip install --upgrade pip
pip install -r requirements.txt

# Download spaCy language model
python -m spacy download en_core_web_sm

# Start the NLP service (keep this terminal open)
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```
Wait for: `FinBERT loaded successfully`

### Step 5 — Set up NestJS backend
Open a new terminal tab (Command + T):
```bash
cd agentrade/apps/api

# Install Node dependencies
npm install --legacy-peer-deps

# Run database migrations
./node_modules/.bin/prisma migrate deploy

# Seed sectors and companies
./node_modules/.bin/ts-node src/config/sectors.seed.ts

# Start the backend (keep this terminal open)
npm run start:dev
```
Wait for: `AgenTrade API running on http://localhost:3001`

### Step 6 — Set up Next.js frontend
Open another new terminal tab:
```bash
cd agentrade/apps/web

# Install Node dependencies
npm install --legacy-peer-deps

# Start the frontend (keep this terminal open)
npm run dev
```
Wait for: `Local: http://localhost:3000`

### Step 7 — Populate initial data
```bash
# Fetch live prices for all companies (~2 min)
curl -X POST http://localhost:3001/api/trigger/quotes

# Fetch price history and run technical analysis (~3 min)
curl -X POST http://localhost:3001/api/trigger/technical

# Compute all scores (~1 min)
curl -X POST http://localhost:3001/api/trigger/full-analysis
```

### Step 8 — Open the dashboard
Go to http://localhost:3000

---

## Running AgenTrade after first install

After the first install you only need:
```bash
bash start-agentrade.sh
```

This starts all four services automatically.

---

## Services and ports

| Service | Port | What it does |
|---|---|---|
| Next.js dashboard | 3000 | The visual interface |
| NestJS backend | 3001 | Business logic and REST API |
| Python NLP service | 8000 | FinBERT sentiment + yfinance data |
| PostgreSQL | 5432 | Permanent data storage |
| Redis | 6379 | Queue jobs and deduplication |

---

## Troubleshooting

**spaCy install fails**
Make sure you are using Python 3.11: `python --version`
If it shows 3.9, delete venv and recreate: `python3.11 -m venv venv`

**FMP returns empty history**
FMP Starter plan does not include historical price data.
AgenTrade uses yfinance (free) for price history instead.
The FMP key is only used for live quotes.

**429 errors from NewsAPI**
Free tier allows 100 requests/day.
The scheduler runs every 30 minutes = 48 calls/day — within limit.
If you hit the limit, wait until midnight UTC for reset.

**NestJS decorator errors**
Make sure `tsconfig.json` has `"useDefineForClassFields": false`

**Prisma migration fails**
Always use `./node_modules/.bin/prisma` not `npx prisma`
EOF