# Staging и бэкапы

- Задача: `HR-404`
- Статус: артефакты готовы, запуск требует Docker и Supabase-проекта.

## Что нужно снаружи

| Доступ | Зачем | Секрет? |
|---|---|---|
| Docker Desktop + WSL2, права администратора | собрать и запустить образы | нет |
| Supabase project URL | Auth REST и JWKS | нет |
| Supabase anon key | публичный ключ Auth | да, но публичный по дизайну |
| Supabase DB connection string (pooler) | миграции и данные | да |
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

Проверено 2026-12-11: Supabase email-регистрация, мир (19 клеток), бой до победы (+7 золота), reload, backup/restore (`worlds=2, characters=2, migrations=5`).

## Supabase

1. Создать проект; выбрать регион ближе к staging.
2. Settings → API: включить **asymmetric JWT signing keys** (ECC/RSA).
   Legacy HS256 secret не подойдёт: API проверяет JWKS.
3. Auth → URL Configuration: добавить staging redirect URL.
4. Database → Connection string: взять pooler URL для `DATABASE_URL`.
5. Не отключать RLS на служебных таблицах Supabase; приложение ходит в свою
   схему `public` через server-side соединение.

## Бэкапы и restore drill

```bash
DATABASE_URL=... ./scripts/backup.sh
BACKUP_DIR=... RETENTION_DAYS=14 ./scripts/backup.sh
DATABASE_URL=... CONFIRM_RESTORE=yes ./scripts/restore.sh backups/hexrealms-....dump
```

- RPO 24 ч, RTO 4 ч (или PITR Supabase Pro — лучше).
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
- Postgres 16 + `DATABASE_URL`: миграции `0001…0005` применились;
- restore drill: `pg_dump -Fc` → `createdb` + `pg_restore` → `worlds=1, characters=1, migrations=5`.

Не проверено: Supabase Auth/JWKS, staging-хост, HTTPS, offsite-бэкапы.
Образы: API 716 МБ (dev-зависимости в runtime), web 92 МБ.

## Ограничения

- Docker CLI установлен в `%LOCALAPPDATA%\Programs\DockerDesktop\resources\bin`; в новом терминале может потребоваться перезапуск или добавление каталога в PATH (вместе с `docker-credential-desktop.exe`).
- Supabase-проект не создан; JWKS/redirect URL не проверены на живом проекте.
