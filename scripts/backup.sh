#!/bin/sh
# AgenTrade Database Backup Script
# Usage: ./backup.sh [database_url]

set -e

DB_URL="${1:-$DATABASE_URL}"
DB_NAME="${DB_NAME:-agentrade}"
BACKUP_DIR="${BACKUP_DIR:-$(dirname "$0")/../backups}"
RETENTION_DAYS="${RETENTION_DAYS:-7}"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_FILE="${BACKUP_DIR}/${DB_NAME}_${TIMESTAMP}.sql.gz"

# Parse database URL if not using direct connection params
if [ -n "$DB_URL" ]; then
  DB_USER=$(echo "$DB_URL" | sed -n 's|.*://\([^:]*\):.*|\1|p')
  DB_PASS=$(echo "$DB_URL" | sed -n 's|.*://[^:]*:\([^@]*\)@.*|\1|p')
  DB_HOST=$(echo "$DB_URL" | sed -n 's|.*@[^:]*:\([0-9]*\)/.*|\1|p')
  DB_PORT=$(echo "$DB_URL" | sed -n 's|.*@[^:]*:\([0-9]*\)/.*|\1|p')
  DB_NAME_FROM_URL=$(echo "$DB_URL" | sed -n 's|.*/\([^?]*\).*|\1|p')
  if [ -n "$DB_NAME_FROM_URL" ]; then
    DB_NAME="$DB_NAME_FROM_URL"
  fi
fi

DB_HOST="${DB_HOST:-localhost}"
DB_PORT="${DB_PORT:-5432}"
DB_USER="${DB_USER:-agentrade}"
DB_PASS="${DB_PASS:-${POSTGRES_PASSWORD:?Set DB_PASS or POSTGRES_PASSWORD}}"

echo "[$(date -Iseconds)] Starting backup of database '${DB_NAME}'"

# Create backup directory if it doesn't exist
mkdir -p "$BACKUP_DIR"

# Check if running in Docker
if command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -q 'agentrade_postgres'; then
  echo "[$(date -Iseconds)] Running backup via Docker container"
  docker exec agentrade_postgres pg_dump -U "$DB_USER" -d "$DB_NAME" -h localhost -p 5432 | gzip > "$BACKUP_FILE"
else
  # Direct pg_dump execution
  if command -v pg_dump >/dev/null 2>&1; then
    export PGPASSWORD="$DB_PASS"
    pg_dump -U "$DB_USER" -d "$DB_NAME" -h "$DB_HOST" -p "$DB_PORT" | gzip > "$BACKUP_FILE"
    unset PGPASSWORD
  else
    echo "[$(date -Iseconds)] ERROR: pg_dump not found and Docker not available"
    exit 1
  fi
fi

if [ -f "$BACKUP_FILE" ]; then
  BACKUP_SIZE=$(du -h "$BACKUP_FILE" | cut -f1)
  echo "[$(date -Iseconds)] Backup completed successfully: ${BACKUP_FILE} (${BACKUP_SIZE})"
else
  echo "[$(date -Iseconds)] ERROR: Backup file was not created"
  exit 1
fi

# Clean up old backups beyond retention period
echo "[$(date -Iseconds)] Cleaning up backups older than ${RETENTION_DAYS} days"
find "$BACKUP_DIR" -name "*.sql.gz" -type f -mtime +"$RETENTION_DAYS" -delete 2>/dev/null || true

# List remaining backups
echo "[$(date -Iseconds)] Current backups:"
ls -lh "$BACKUP_DIR"/*.sql.gz 2>/dev/null || echo "  No backups found"

echo "[$(date -Iseconds)] Backup process complete"
