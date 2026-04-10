#!/usr/bin/env sh
# GeoThread Quick Start
# Usage:
#   ./scripts/start.sh          — start core services + dev servers
#   ./scripts/start.sh --full   — also start monitoring stack (Prometheus + Grafana)

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

# ── Colors ──────────────────────────────────────────────────
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

log()  { printf "${GREEN}[start]${NC} %s\n" "$1"; }
warn() { printf "${YELLOW}[start]${NC} %s\n" "$1"; }
err()  { printf "${RED}[start]${NC} %s\n" "$1" >&2; }

# ── Flags ───────────────────────────────────────────────────
FULL=false
for arg in "$@"; do
  case "$arg" in
    --full) FULL=true ;;
  esac
done

# ── Pre-flight checks ──────────────────────────────────────
check_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    err "$1 is required but not installed. Aborting."
    exit 1
  fi
}

check_cmd docker
check_cmd docker-compose

# Verify Docker daemon is running
if ! docker info >/dev/null 2>&1; then
  err "Docker is not running. Start Docker and try again."
  exit 1
fi

log "Docker is running"

# ── Copy .env if missing ───────────────────────────────────
if [ ! -f "$PROJECT_DIR/.env" ]; then
  if [ -f "$PROJECT_DIR/.env.example" ]; then
    cp "$PROJECT_DIR/.env.example" "$PROJECT_DIR/.env"
    log "Created .env from .env.example"
  fi
fi

# ── Start core infrastructure ──────────────────────────────
log "Starting core infrastructure (postgres, redis, ollama)..."
docker-compose -f "$PROJECT_DIR/docker-compose.yml" up -d postgres redis ollama

# ── Start monitoring (optional) ────────────────────────────
if [ "$FULL" = true ]; then
  log "Starting monitoring stack (prometheus, grafana)..."
  docker-compose -f "$PROJECT_DIR/docker-compose.yml" up -d prometheus grafana
fi

# ── Wait for PostgreSQL ────────────────────────────────────
log "Waiting for PostgreSQL to be ready..."
MAX_RETRIES=30
RETRY=0
while ! docker exec geothread_postgres pg_isready -U geothread >/dev/null 2>&1; do
  RETRY=$((RETRY + 1))
  if [ "$RETRY" -ge "$MAX_RETRIES" ]; then
    err "PostgreSQL did not become ready in time."
    exit 1
  fi
  sleep 1
done
log "PostgreSQL is ready"

# ── Run Prisma migrations ──────────────────────────────────
log "Running Prisma migrations..."
cd "$PROJECT_DIR/apps/api"
npx prisma migrate deploy

# ── Start API in dev mode ──────────────────────────────────
log "Starting API in dev mode..."
cd "$PROJECT_DIR/apps/api"
npm run start:dev &
API_PID=$!

# ── Start Web in dev mode ──────────────────────────────────
log "Starting web in dev mode..."
cd "$PROJECT_DIR/apps/web"
npm run dev &
WEB_PID=$!

# ── Summary ────────────────────────────────────────────────
echo ""
log "GeoThread is starting up!"
echo ""
echo "  API:  http://localhost:3001"
echo "  Web:  http://localhost:3000"
echo "  Swagger: http://localhost:3001/api"
if [ "$FULL" = true ]; then
  echo "  Prometheus: http://localhost:9090"
  echo "  Grafana:    http://localhost:3002"
fi
echo ""
warn "Press Ctrl+C to stop the dev servers (infrastructure keeps running)"
warn "Run 'docker-compose down' to stop all services"
echo ""

# Wait for dev servers
wait $API_PID $WEB_PID
