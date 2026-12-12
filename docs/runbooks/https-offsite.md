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

`backup` уже пишет локально в `BACKUP_HOST_DIR`. Дополнительно он копирует
`.dump` и `.sha256` в `OFFSITE_BACKUP_HOST_DIR` и проверяет контрольную сумму.

```dotenv
BACKUP_HOST_DIR=./backups
OFFSITE_BACKUP_HOST_DIR=./backups-offsite
```

Для настоящего offsite смонтируйте сетевой диск/NFS/SMB в
`OFFSITE_BACKUP_HOST_DIR` или синхронизируйте каталог во внешнее хранилище
(rclone/S3) отдельной задачей. Скрипт не содержит облачных ключей.

Проверка вручную:

```powershell
docker compose --env-file .env.production -f docker-compose.prod.yml run --rm --no-deps backup --once
Get-ChildItem backups-offsite | Select-Object -Last 4
Get-Content (Get-ChildItem backups-offsite -Filter *.sha256 | Select-Object -Last 1).FullName
```

Ожидаемо: `.dump`, `.dump.sha256` и строка `offsite ok` в логе.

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
