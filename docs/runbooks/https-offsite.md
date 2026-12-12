# HTTPS и offsite-бэкапы

Этот runbook включает TLS и вторую копию бэкапов. По умолчанию production
работает по HTTP на `localhost:8081`; шаги ниже требуют домена и сертификата.

## 1. Домен и сертификат

1. Направьте `A`/`AAAA` записи домена на хост.
2. Получите сертификат (Let's Encrypt/certbot или Cloudflare Origin):
   - `fullchain.pem` и `privkey.pem` положите в `deploy/certs/` (каталог в `.gitignore`);
   - не коммитьте ключи.
3. В `.env.production`:
   - `PUBLIC_APP_URL=https://<домен>`;
   - при необходимости `WEB_PORT` не используется в HTTPS-режиме.
4. Запуск:

```powershell
docker compose --env-file .env.production -f docker-compose.prod.yml -f docker-compose.https.yml up -d --build
```

5. Проверка:

```powershell
curl.exe -I http://<домен>          # 301 -> https
curl.exe -I https://<домен>         # 200, HSTS
curl.exe https://<домен>/api/health
```

Сертификат обновляется на хосте (certbot); после обновления:

```powershell
docker compose --env-file .env.production -f docker-compose.prod.yml -f docker-compose.https.yml exec web nginx -s reload
```

## 2. Offsite-копия бэкапов

Есть два уровня:

1. Локальное зеркало `OFFSITE_BACKUP_HOST_DIR` (уже включено в `backup`).
2. Настоящее offsite через rclone: S3/B2/WebDAV/сетевой диск.

### Локальное зеркало

`backup` копирует `.dump` и `.sha256` в `OFFSITE_BACKUP_HOST_DIR` и проверяет
контрольную сумму.

```dotenv
BACKUP_HOST_DIR=./backups
OFFSITE_BACKUP_HOST_DIR=./backups-offsite
```

### Rclone/S3

1. Скопируйте `deploy/rclone.conf.example` в `deploy/rclone/rclone.conf`.
2. Заполните S3/B2/WebDAV remote без коммита секретов.
3. В `.env.production`:

```dotenv
OFFSITE_REMOTE=offsite:hexrealms-backups
RCLONE_CONFIG_HOST_DIR=./deploy/rclone
OFFSITE_SYNC_INTERVAL_SECONDS=3600
```

4. Запустите профиль:

```powershell
docker compose --env-file .env.production -f docker-compose.prod.yml --profile offsite up -d offsite
```

5. Проверка:

```powershell
docker compose --env-file .env.production -f docker-compose.prod.yml logs --tail 20 offsite
docker compose --env-file .env.production -f docker-compose.prod.yml exec offsite rclone lsf offsite:hexrealms-backups
```

Ожидаемо: `[offsite] ok`, в remote есть `.dump` и `.dump.sha256`. Скрипт
использует `rclone copy --checksum`; удаление старых копий на remote настройте
lifecycle-политикой бакета.

## 3. Restore drill

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/restore-drill.ps1
```

Скрипт поднимает временную БД и проверяет `worlds`, `characters`,
`schema_migrations`.

## 4. Ограничения

- TLS-конфиг не включён по умолчанию: без сертификатов контейнер web не стартует.
- Offsite в репозитории — это второй каталог/монтирование, а не облако.
- Секреты и приватные ключи не коммитятся.
