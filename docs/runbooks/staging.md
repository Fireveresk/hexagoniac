# Staging и бэкапы

- Задача: `HR-404`
- Статус: staging проверен; БД локальная, Supabase — только Auth. Production-вариант — `docs/runbooks/production.md`.

## Что нужно снаружи

| Доступ | Зачем | Секрет? |
|---|---|---|
| Docker Desktop + WSL2, права администратора | собрать и запустить образы | нет |
| Supabase project URL | Auth REST и JWKS | нет |
| Supabase anon key | публичный ключ Auth | да, но публичный по дизайну |
| Локальный диск | Postgres volume и бэкапы | нет |
| Доступ к настройке Auth (asymmetric JWT, redirect URLs) | проверка токенов | нет |
| Staging-домен/DNS или хост-платформа | HTTPS и адрес | нет |
| S3/R2 bucket (опционально) | offsite-бэкапы | да |

`service_role` приложению не нужен: используем только anon key и server-side
`DATABASE_URL`. Не присылайте секреты в чат — положите их в `.env.staging`
или в секреты CI/хостинга.

## Запуск

```powershell
Copy-Item .env.staging.example .env.staging
# заполнить SUPABASE_URL, SUPABASE_ANON_KEY; POSTGRES_PASSWORD можно оставить локальным
docker compose --env-file .env.staging -f docker-compose.staging.yml up -d --build
docker compose --env-file .env.staging -f docker-compose.staging.yml ps
```

Стек staging: `postgres:16` (игровая БД), `api` (Supabase Auth + локальный Postgres), `web` (nginx).
Supabase используется только для Auth/JWKS; данные игры — в локальном Postgres.

Проверка:

```powershell
curl http://localhost:8088/api/health
curl http://localhost:8088/api/ready
```

Проверено 2026-12-11: Supabase email-регистрация, мир (19 клеток), бой до победы (+7 золота), reload, backup/restore (`worlds=22, characters=22, migrations=6`).

## Supabase

1. Создать проект; выбрать регион ближе к staging.
2. Settings → API: включить **asymmetric JWT signing keys** (ECC/RSA).
   Legacy HS256 secret не подойдёт: API проверяет JWKS.
3. Auth → URL Configuration: добавить staging URL и `/reset-password`; для писем
   восстановления настроить SMTP.
4. Database не используется: игровая БД локальная. Supabase Postgres pooler
   оставлен как production-опция (IPv4 add-on/direct host).

## Бэкапы и restore drill

```bash
DATABASE_URL=... ./scripts/backup.sh
BACKUP_DIR=... RETENTION_DAYS=14 ./scripts/backup.sh
DATABASE_URL=... CONFIRM_RESTORE=yes ./scripts/restore.sh backups/hexrealms-....dump
```

- RPO 24 ч, RTO 4 ч; автоматические бэкапы production-стека — `docs/runbooks/production.md`.
- Раз в месяц восстанавливать дамп в отдельную БД и прогонять smoke:
  login → world → move → event → reload.
- Хранить дампы offsite (S3/R2) с шифрованием и retention 14–30 дней.

## Проверено локально (2026-12-11)

Docker Desktop 29.10.1, Compose v5.8.1, engine `linux/amd64`:

- `docker build -f Dockerfile.api -t hexrealms-api:staging .` — успешно;
- `docker build -f Dockerfile.web -t hexrealms-web:staging .` — успешно;
- API-контейнер healthy, `GET /health` → 200;
- nginx-прокси: `GET http://localhost:8088/api/health` → 200;
- вход → создание мира → чтение снапшота через контейнеры: 19 клеток, 3 события;
- Postgres 16 + `DATABASE_URL`: миграции `0001…0006` применились;
- restore drill: `pg_dump -Fc` → `createdb` + `pg_restore` → `worlds=22, characters=22, migrations=6`.

Проверено также: Supabase email-регистрация/логин, JWKS, production-local стек с
автоматическим бэкапом и restore drill (`worlds=22, characters=22, migrations=6`).

Не проверено: внешний HTTPS-хост, offsite-бэкапы, PITR.
Образы: API 716 МБ (dev-зависимости в runtime), web 92 МБ.

## Ограничения

- Docker CLI установлен в `%LOCALAPPDATA%\Programs\DockerDesktop\resources\bin`; в новом терминале может потребоваться перезапуск или добавление каталога в PATH (вместе с `docker-credential-desktop.exe`).
- Supabase Postgres pooler не используется; при переходе на него нужен IPv4 add-on/direct host.
- Бэкапы production-local лежат на том же хосте; для offsite нужна синхронизация.
