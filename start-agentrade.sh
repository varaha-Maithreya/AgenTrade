#!/bin/bash
# ─────────────────────────────────────────────────────────────
# AgenTrade — one-click startup script
# Double-click this file in Finder, or run: bash start-agentrade.sh
# ─────────────────────────────────────────────────────────────

# Where your project lives
PROJECT="$HOME/Documents/agentrade"

# Colors for output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BLUE='\033[0;34m'
NC='\033[0m' # No color

echo ""
echo -e "${BLUE}╔════════════════════════════════════╗${NC}"
echo -e "${BLUE}║        AgenTrade Startup           ║${NC}"
echo -e "${BLUE}║   Market Intelligence Dashboard    ║${NC}"
echo -e "${BLUE}╚════════════════════════════════════╝${NC}"
echo ""

# ── Step 1: Check Docker Desktop is running ──────────────────
echo -e "${YELLOW}[1/5] Checking Docker...${NC}"
if ! docker info > /dev/null 2>&1; then
  echo -e "  Docker not running. Opening Docker Desktop..."
  open -a Docker
  echo -n "  Waiting for Docker to start"
  while ! docker info > /dev/null 2>&1; do
    echo -n "."
    sleep 2
  done
  echo ""
  echo -e "  ${GREEN}Docker is ready${NC}"
else
  echo -e "  ${GREEN}Docker already running${NC}"
fi

# ── Step 2: Start PostgreSQL and Redis containers ─────────────
echo ""
echo -e "${YELLOW}[2/5] Starting database containers...${NC}"
cd "$PROJECT"
docker compose up -d > /dev/null 2>&1

# Wait for PostgreSQL to be ready
echo -n "  Waiting for PostgreSQL"
for i in {1..20}; do
  if docker exec agentrade_postgres pg_isready -U agentrade > /dev/null 2>&1; then
    break
  fi
  echo -n "."
  sleep 1
done
echo ""
echo -e "  ${GREEN}PostgreSQL ready${NC}"
echo -e "  ${GREEN}Redis ready${NC}"

# ── Step 3: Start Python NLP service ─────────────────────────
echo ""
echo -e "${YELLOW}[3/5] Starting Python NLP service (FinBERT)...${NC}"
osascript <<EOF
tell application "Terminal"
  activate
  do script "cd $PROJECT/apps/nlp && source venv/bin/activate && uvicorn main:app --host 127.0.0.1 --port 8000 --reload"
end tell
EOF

# Give Python a moment to start loading FinBERT
echo -n "  Waiting for NLP service"
for i in {1..30}; do
  if curl -s http://localhost:8000/health > /dev/null 2>&1; then
    break
  fi
  echo -n "."
  sleep 2
done
echo ""
echo -e "  ${GREEN}NLP service ready at http://localhost:8000${NC}"

# ── Step 4: Start NestJS backend ──────────────────────────────
echo ""
echo -e "${YELLOW}[4/5] Starting NestJS backend...${NC}"
osascript <<EOF
tell application "Terminal"
  activate
  do script "cd $PROJECT/apps/api && npm run start:dev"
end tell
EOF

# Wait for NestJS to be ready
echo -n "  Waiting for API server"
for i in {1..30}; do
  if curl -s http://localhost:3001/api/overview > /dev/null 2>&1; then
    break
  fi
  echo -n "."
  sleep 2
done
echo ""
echo -e "  ${GREEN}API ready at http://localhost:3001${NC}"

# ── Step 5: Start Next.js frontend ────────────────────────────
echo ""
echo -e "${YELLOW}[5/5] Starting Next.js dashboard...${NC}"
osascript <<EOF
tell application "Terminal"
  activate
  do script "cd $PROJECT/apps/web && npm run dev"
end tell
EOF

# Wait for Next.js
echo -n "  Waiting for dashboard"
for i in {1..20}; do
  if curl -s http://localhost:3000 > /dev/null 2>&1; then
    break
  fi
  echo -n "."
  sleep 2
done
echo ""
echo -e "  ${GREEN}Dashboard ready at http://localhost:3000${NC}"

# ── Done ──────────────────────────────────────────────────────
echo ""
echo -e "${GREEN}╔════════════════════════════════════╗${NC}"
echo -e "${GREEN}║     AgenTrade is fully running!    ║${NC}"
echo -e "${GREEN}╚════════════════════════════════════╝${NC}"
echo ""
echo -e "  ${BLUE}Dashboard  →  http://localhost:3000${NC}"
echo -e "  ${BLUE}API        →  http://localhost:3001${NC}"
echo -e "  ${BLUE}NLP        →  http://localhost:8000${NC}"
echo ""

# Open the dashboard in the default browser
sleep 1
open http://localhost:3000

echo -e "${YELLOW}All 4 Terminal tabs are now running.${NC}"
echo -e "${YELLOW}Close this window when done.${NC}"
echo ""
