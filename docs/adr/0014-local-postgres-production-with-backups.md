# ADR-0014. Локальный Postgres в production, Supabase только для Auth

- Статус: accepted
- Дата: 2026-12-11
- Контекст: `HR-404`, ADR-0006, ADR-0013

## Контекст

Планировалось держать игровые данные в Supabase Postgres (ADR-0006, ADR-0013).
На staging выяснилось: Supabase pooler зависает на `COMMIT` транзакций с
несколькими `INSERT` (воспроизводится и через `psql`, не только приложением).
Restart проекта временно помогает, затем проблема возвращается. IPv4 add-on /
direct host не включён, IPv6 из локального Docker недоступен.

Владелец продукта сознательно выбрал локальный Postgres с автоматическими
бэкапами вместо Supabase Postgres; Supabase остаётся только IdP.

## Решение

1. Production/staging-БД — **Postgres 16 в Docker Compose** на том же хосте.
2. Supabase используется только для Auth: регистрация, логин, refresh,
   recovery, JWKS. `service_role` не нужен.
3. Данные и схема живут в `public` локального Postgres; миграции применяет API.
4. Бэкапы — отдельный сервис `backup`:
   - `pg_dump --format=custom` сразу после старта и каждые `BACKUP_INTERVAL_SECONDS`
     (по умолчанию 24 ч);
   - `.sha256` рядом с дампом;
   - retention `RETENTION_DAYS` (по умолчанию 14);
   - каталог на хосте (`BACKUP_HOST_DIR`), чтобы можно было копировать offsite.
5. Restore drill — `scripts/restore-drill.ps1`: SHA256 → восстановление в
   `hexrealms_restore` → проверка counts (`worlds`, `characters`, `migrations`).
6. RPO = интервал бэкапа (24 ч), RTO ≈ 4 ч. PITR и реплика не входят в MVP.

## Последствия

Плюсы:

- транзакции и DDL работают предсказуемо;
- нет зависимости от Supabase pooler и его лимитов;
- полный контроль над бэкапами и восстановлением;
- Auth можно менять независимо от БД.

Минусы:

- один хост — единая точка отказа;
- нет PITR/реплики;
- бэкапы на том же диске не защищают от потери диска, нужен offsite;
- Supabase Auth остаётся внешней зависимостью для новых логинов.

## Отклонённые альтернативы

- **Supabase Postgres + pooler** — нестабильные транзакции.
- **Supabase IPv4 add-on + direct host** — требует платной опции и не проверен;
  можно вернуться, если появится требование единой БД.
- **Внешний managed Postgres** — дополнительный поставщик и расходы; локальный
  Postgres уже проверен.
- **PGlite в production** — запрещён ADR-0013.

## Проверка

- `docker-compose.prod.yml` + `backup` сервис.
- `scripts/restore-drill.ps1`: `worlds=22, characters=22, migrations=6`.
- `docs/runbooks/production.md`.
