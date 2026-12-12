#!/bin/sh
# Автоматические бэкапы Postgres в custom-формате + sha256 + retention.
# Запускается сервисом backup; ручной запуск: docker compose ... run --rm backup --once
set -eu

: "${PGHOST:?PGHOST обязателен}"
: "${PGUSER:?PGUSER обязателен}"
: "${PGDATABASE:?PGDATABASE обязателен}"

BACKUP_DIR="${BACKUP_DIR:-/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
INTERVAL="${BACKUP_INTERVAL_SECONDS:-86400}"
OFFSITE_DIR="${OFFSITE_BACKUP_DIR:-}"

mkdir -p "$BACKUP_DIR"

backup_once() {
  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  file="$BACKUP_DIR/hexrealms-$stamp.dump"
  part="$file.part"
  rm -f "$part"

  echo "[backup] $(date -u +%Y-%m-%dT%H:%M:%SZ) -> $file"
  if ! pg_dump --format=custom --no-owner --file="$part"; then
    echo "[backup] pg_dump failed" >&2
    rm -f "$part"
    return 1
  fi
  mv "$part" "$file"
  sha256sum "$file" >"$file.sha256"

  find "$BACKUP_DIR" -name 'hexrealms-*.dump' -mtime "+$RETENTION_DAYS" -delete
  find "$BACKUP_DIR" -name 'hexrealms-*.dump.sha256' -mtime "+$RETENTION_DAYS" -delete

  if [ -n "$OFFSITE_DIR" ]; then
    mkdir -p "$OFFSITE_DIR"
    cp "$file" "$OFFSITE_DIR/"
    cp "$file.sha256" "$OFFSITE_DIR/"
    (cd "$OFFSITE_DIR" && sha256sum -c "$(basename "$file").sha256")
    find "$OFFSITE_DIR" -name 'hexrealms-*.dump' -mtime "+$RETENTION_DAYS" -delete
    find "$OFFSITE_DIR" -name 'hexrealms-*.dump.sha256' -mtime "+$RETENTION_DAYS" -delete
    echo "[backup] offsite ok -> $OFFSITE_DIR"
  fi

  echo "[backup] ok $(wc -c <"$file") bytes"
}

if [ "${1:-}" = "--once" ]; then
  backup_once
  exit 0
fi

while true; do
  backup_once || echo "[backup] will retry in ${INTERVAL}s" >&2
  sleep "$INTERVAL"
done
