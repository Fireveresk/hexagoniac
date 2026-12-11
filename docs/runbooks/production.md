# Production-local: локальный Postgres + Supabase Auth

- Статус: production-подобный стек проверен 2026-12-11.
- БД: локальный Postgres 16 в Docker, том `hexrealms-prod_prod-postgres-data`.
- Auth: Supabase (ES256/JWKS). Supabase Postgres **не используется**.
- Наружу открыт только web-порт (`WEB_PORT`, по умолчанию 8080).

## 1. Подготовка

```powershell
Copy-Item .env.production.example .env.production
# POSTGRES_PASSWORD: только URL-safe hex, например:
# openssl rand -hex 24
# Заполнить SUPABASE_URL и SUPABASE_ANON_KEY.
```

`POSTGRES_PASSWORD` попадает в `DATABASE_URL`, поэтому не используйте `@ : / ? #`
и пробелы. Hex безопасен.

Секреты не коммитятся: `.env.production` в `.gitignore`.

## 2. Запуск

```powershell
docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build
docker compose --env-file .env.production -f docker-compose.prod.yml ps
```

Проверка:

```powershell
Invoke-RestMethod http://127.0.0.1:8080/api/health
Invoke-RestMethod http://127.0.0.1:8080/api/ready
node scripts/smoke.mjs http://127.0.0.1:8080
```

`smoke.mjs` проходит health → auth → мир → ход → инвентарь. Если `BASE_URL`
внешний, используйте HTTPS.

Для внешнего доступа поставьте HTTPS-прокси (Caddy/nginx/Traefik) перед web-портом.
Порт Postgres наружу **не публикуется**.

## 3. Auth: refresh и сброс пароля

- Access token живёт ~1 ч; web автоматически обновляет его по refresh-токену за 60 с до истечения.
- «Забыли пароль?» на странице входа отправляет письмо Supabase.
- В Supabase Auth → URL Configuration добавьте:
  - `PUBLIC_APP_URL` (например `http://localhost:8080`);
  - redirect `${PUBLIC_APP_URL}/reset-password`.
- Для реальной доставки писем настройте SMTP в Supabase Auth; без него recover
  вернёт `sent: true`, но письмо не придёт.
- Supabase recovery-link должен использовать implicit flow (access_token в hash).
  Страница `/reset-password` читает `access_token` из hash.

## 4. Автоматические бэкапы

Сервис `backup`:

- делает `pg_dump --format=custom` сразу после старта и далее каждые
  `BACKUP_INTERVAL_SECONDS` (по умолчанию 86400 = 24 ч);
- пишет `.dump` и `.dump.sha256` в `BACKUP_HOST_DIR` (по умолчанию `./backups`);
- удаляет дампы старше `RETENTION_DAYS` (по умолчанию 14);
- healthcheck проверяет, что последний дамп не старше `BACKUP_MAX_AGE_MINUTES`
  (по умолчанию 2880 = 48 ч);
- работает в отдельном контейнере, не блокирует API.

```powershell
docker compose --env-file .env.production -f docker-compose.prod.yml logs -f backup
```

Ручной бэкап:

```powershell
docker compose --env-file .env.production -f docker-compose.prod.yml run --rm --no-deps backup --once
```

Проверка целостности:

```powershell
Get-ChildItem backups\*.dump | Sort-Object LastWriteTime | Select-Object -Last 1
Get-Content (Get-ChildItem backups\*.dump.sha256 | Sort-Object LastWriteTime | Select-Object -Last 1)
```

## 5. Restore drill

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\restore-drill.ps1
```

Скрипт:

1. берёт последний дамп (или путь аргументом);
2. проверяет SHA256;
3. восстанавливает в `hexrealms_restore`;
4. печатает counts и падает, если `worlds/characters/migrations` пусты.

Пример с конкретным дампом:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\restore-drill.ps1 -Dump .\backups\hexrealms-20261211T120000Z.dump
```

Восстановление **боевой** БД — только осознанно и после отдельного бэкапа;
`scripts/restore.sh` оставлен для этого сценария.

## 6. Offsite и retention

`BACKUP_HOST_DIR` по умолчанию на том же диске. Для реальной защиты:

- синхронизировать каталог в S3/R2/внешний диск (rclone/robocopy);
- хранить 14–30 дней;
- шифровать архив;
- раз в месяц прогонять `restore-drill.ps1` и smoke
  login → world → move → combat → reload.

RPO = интервал бэкапа (24 ч), RTO ≈ 4 ч. PITR нет: это цена локального Postgres.

## 7. Обновление

```powershell
# 1. Свежий бэкап
docker compose --env-file .env.production -f docker-compose.prod.yml run --rm --no-deps backup --once
# 2. Код
git pull
# 3. Пересборка и рестарт
docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build
# 4. Проверка
Invoke-RestMethod http://127.0.0.1:8080/api/health
```

Миграции применяются API при старте. Перед обновлением с миграциями — бэкап
обязателен.

## 8. Ограничения

- Один хост: диск/хост — единая точка отказа.
- Нет PITR и реплики.
- Бэкапы на том же диске не защищают от потери диска; нужен offsite.
- Supabase Auth остаётся внешней зависимостью: при недоступности Supabase
  новые логины не работают, уже выданные токены живут до истечения.
