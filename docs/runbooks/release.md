# Release checklist — v0.1.1

- Дата: 2026-12-11
- Задачи: `HR-404`, `HR-407`

## Перед релизом

1. `pnpm install --frozen-lockfile`
2. `pnpm run build`
3. `pnpm run typecheck && pnpm run test && pnpm run lint && pnpm run format:check`
4. `pnpm run test:e2e` (27 тестов)
5. `pnpm run balance` (56% / 3 раунда на ровном тире)
6. `pnpm run perf` (p95 и gzip в бюджете)
7. `node scripts/render-backlog.mjs --check`
8. Проверить `.env` против `.env.example`; секреты только в хранилище.

## Миграции

- Применяются при старте API (`applyMigrations`).
- На staging прогнать на копии БД, затем на основной.
- Проверить `0005_character_equipment`, `0006_dungeon_combat`,
  `0007_character_quests` и unique-индекс `dungeon_active_user_idx`.

## Staging

Локальный staging: Supabase Auth + Postgres 16 в compose.

1. Собрать образы API и web: `docker compose --env-file .env.staging -f docker-compose.staging.yml build`.
2. Поднять staging по `docs/runbooks/staging.md`: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `AUTH_MODE=supabase`; игровая БД — контейнер `postgres`.
3. Настроить asymmetric JWT signing keys и redirect URLs staging-домена.
4. Прогнать smoke: login → create world → move → event → dungeon → combat → reload.
5. Проверить CORS и CSP на web-хостинге.
6. Для production с Supabase Postgres включить IPv4 add-on и использовать direct host `db.<ref>.supabase.co:5432`.
7. Настроить автоматические бэкапы (`docker-compose.prod.yml`) и restore drill: RPO 24 ч, RTO 4 ч.

## Релиз

1. Обновить версии пакетов и `CHANGELOG.md`.
2. Собрать артефакты, зафиксировать commit SHA.
3. Поставить тег `v0.1.1`; для remote — `git push origin v0.1.1`.
4. Задеплоить API → миграции → web.
5. Дымовой сценарий на 5 минут: вход, мир, событие, подземелье, бой, reload.
6. Проверить health/ready и логи без `seed`/тел запросов.
7. `node scripts/smoke.mjs https://<staging-host>` — health → auth → мир → ход → инвентарь.
8. Проверить `docker compose ... ps`: api/web/postgres/backup healthy; backup logs без ошибок.

## Откат

- Держать предыдущий образ API и web.
- Миграции только аддитивные; откат кода без отката схемы.
- При деградации БД — восстановить из последнего бэкапа, RTO 4 ч.
- Отключить новый трафик, вернуть предыдущий тег.

## Известные ограничения

- Staging/production-local проверены (Supabase Auth + локальный Postgres) с автоматическими бэкапами и restore drill. Supabase Postgres pooler — опция при IPv4 add-on/direct host.
- Git-тег `v0.1.0` опубликован; изменения после тега — в `master`, релиз `v0.1.1`. CI на `master` зелёный.
- PvP, групповые бои, лут сундуков подземелья — после MVP.
