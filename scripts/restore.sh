#!/bin/sh
# AgenTrade Database Restore Script
# Usage: ./restore.sh [backup_file] [database_url]

set -e

BACKUP_FILE="${1:-}"
DB_URL="${2:-$DATABASE_URL}"
DB_NAME="${DB_NAME:-agentrade}"
BACKUP_DIR="${BACKUP_DIR:-$(dirname "$0")/../backups}"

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

# If no backup file specified, list available backups
if [ -z "$BACKUP_FILE" ]; then
  echo "Available backups in ${BACKUP_DIR}:"
  echo ""
  
  if [ -d "$BACKUP_DIR" ]; then
    BACKUPS=$(ls -1t "$BACKUP_DIR"/*.sql.gz 2>/dev/null)
    if [ -z "$BACKUPS" ]; then
      echo "  No backups found."
      exit 1
    fi
    
    i=1
    for f in $BACKUPS; do
      SIZE=$(du -h "$f" | cut -f1)
      echo "  ${i}) $(basename "$f") (${SIZE})"
      i=$((i + 1))
    done
    echo ""
    echo "Usage: $0 <backup_number_or_filename> [database_url]"
    exit 0
  else
    echo "  Backup directory not found: ${BACKUP_DIR}"
    exit 1
  fi
fi

# Resolve backup file path
if [ -f "$BACKUP_FILE" ]; then
  RESOLVED_FILE="$BACKUP_FILE"
elif [ -f "${BACKUP_DIR}/${BACKUP_FILE}" ]; then
  RESOLVED_FILE="${BACKUP_DIR}/${BACKUP_FILE}"
elif echo "$BACKUP_FILE" | grep -qE '^[0-9]+$'; then
  # Numeric selection
  BACKUPS=$(ls -1t "$BACKUP_DIR"/*.sql.gz 2>/dev/null)
  i=1
  for f in $BACKUPS; do
    if [ "$i" -eq "$BACKUP_FILE" ]; then
      RESOLVED_FILE="$f"
      break
    fi
    i=$((i + 1))
  done
  
  if [ -z "$RESOLVED_FILE" ]; then
    echo "ERROR: Backup number ${BACKUP_FILE} not found"
    exit 1
  fi
else
  echo "ERROR: Backup file not found: ${BACKUP_FILE}"
  exit 1
fi

echo "[$(date -Iseconds)] Preparing to restore from: ${RESOLVED_FILE}"
echo "[$(date -Iseconds)] Target database: ${DB_NAME} at ${DB_HOST}:${DB_PORT}"
echo ""
echo "WARNING: This will OVERWRITE the current database '${DB_NAME}'."
echo "All existing data will be lost."
printf "Are you sure you want to continue? (y/N): "

# Read confirmation (non-interactive if piped)
if [ -t 0 ]; then
  read -r CONFIRM
else
  CONFIRM="y"
fi

if [ "$CONFIRM" != "y" ] && [ "$CONFIRM" != "Y" ]; then
  echo "Restore cancelled."
  exit 0
fi

echo "[$(date -Iseconds)] Starting restore..."

# Drop and recreate database
if command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -q 'agentrade_postgres'; then
  echo "[$(date -Iseconds)] Using Docker container for restore"
  
  # Drop and recreate via Docker
  docker exec agentrade_postgres psql -U "$DB_USER" -d postgres -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${DB_NAME}' AND pid <> pg_backend_pid();" 2>/dev/null || true
  docker exec agentrade_postgres psql -U "$DB_USER" -d postgres -c "DROP DATABASE IF EXISTS ${DB_NAME};"
  docker exec agentrade_postgres psql -U "$DB_USER" -d postgres -c "CREATE DATABASE ${DB_NAME};"
  
  # Restore from backup
  gunzip -c "$RESOLVED_FILE" | docker exec -i agentrade_postgres psql -U "$DB_USER" -d "$DB_NAME"
else
  # Direct restore
  export PGPASSWORD="$DB_PASS"
  
  if command -v psql >/dev/null 2>&1; then
    # Terminate existing connections
    psql -U "$DB_USER" -d postgres -h "$DB_HOST" -p "$DB_PORT" -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${DB_NAME}' AND pid <> pg_backend_pid();" 2>/dev/null || true
    psql -U "$DB_USER" -d postgres -h "$DB_HOST" -p "$DB_PORT" -c "DROP DATABASE IF EXISTS ${DB_NAME};"
    psql -U "$DB_USER" -d postgres -h "$DB_HOST" -p "$DB_PORT" -c "CREATE DATABASE ${DB_NAME};"
    
    # Restore from backup
    gunzip -c "$RESOLVED_FILE" | psql -U "$DB_USER" -d "$DB_NAME" -h "$DB_HOST" -p "$DB_PORT"
    
    unset PGPASSWORD
  else
    echo "ERROR: psql not found and Docker not available"
    exit 1
  fi
fi

echo "[$(date -Iseconds)] Restore completed successfully from ${RESOLVED_FILE}"
