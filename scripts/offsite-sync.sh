#!/bin/sh
# Offsite-синхронизация бэкапов через rclone (S3/B2/WebDAV/сетевой диск).
# Запускается отдельным compose-профилем offsite; локальный backup остаётся источником.
set -eu

: "${OFFSITE_REMOTE:?OFFSITE_REMOTE обязателен (например offsite:hexrealms-backups)}"
: "${RCLONE_CONFIG:?RCLONE_CONFIG обязателен}"

BACKUP_DIR="${BACKUP_DIR:-/backups}"
INTERVAL="${OFFSITE_SYNC_INTERVAL_SECONDS:-3600}"

mkdir -p /tmp
while true; do
  echo "[offsite] $(date -u +%Y-%m-%dT%H:%M:%SZ) sync $BACKUP_DIR -> $OFFSITE_REMOTE"
  if rclone --config "$RCLONE_CONFIG" copy "$BACKUP_DIR" "$OFFSITE_REMOTE" \
    --include 'hexrealms-*.dump' \
    --include 'hexrealms-*.dump.sha256' \
    --checksum \
    --create-empty-src-dirs; then
    touch /tmp/offsite-ok
    echo "[offsite] ok"
  else
    echo "[offsite] sync failed, retry in ${INTERVAL}s" >&2
  fi
  sleep "$INTERVAL"
done
