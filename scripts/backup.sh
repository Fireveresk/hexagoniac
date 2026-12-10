#!/usr/bin/env bash
# Бэкап staging-БД: pg_dump custom format + sha256 + retention.
# Требует DATABASE_URL и pg_dump (postgresql-client).
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL обязателен}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
FILE="$BACKUP_DIR/hexrealms-$STAMP.dump"

mkdir -p "$BACKUP_DIR"
pg_dump "$DATABASE_URL" --format=custom --no-owner --file="$FILE"
sha256sum "$FILE" > "$FILE.sha256"

echo "Бэкап: $FILE"
cat "$FILE.sha256"

find "$BACKUP_DIR" -name 'hexrealms-*.dump' -mtime "+$RETENTION_DAYS" -delete
find "$BACKUP_DIR" -name 'hexrealms-*.dump.sha256' -mtime "+$RETENTION_DAYS" -delete
