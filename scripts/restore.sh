#!/usr/bin/env bash
# Восстановление staging-БД из custom-дампа.
# ВНИМАНИЕ: операция destructive. Запускайте только на копии или с подтверждением.
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL обязателен}"
DUMP="${1:?Укажите путь к .dump}"

if [[ "${CONFIRM_RESTORE:-}" != "yes" ]]; then
  echo "Отказ: установите CONFIRM_RESTORE=yes для восстановления."
  exit 1
fi

if [[ -f "$DUMP.sha256" ]]; then
  sha256sum -c "$DUMP.sha256"
fi

pg_restore --clean --if-exists --no-owner --dbname="$DATABASE_URL" "$DUMP"
echo "Восстановлено из $DUMP"
