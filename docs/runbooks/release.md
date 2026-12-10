# Release checklist — v0.1.0

- Дата: 2026-12-11
- Задачи: `HR-404`, `HR-407`

## Перед релизом

1. `pnpm install --frozen-lockfile`
2. `pnpm run build`
3. `pnpm run typecheck && pnpm run test && pnpm run lint && pnpm run format:check`
4. `pnpm run test:e2e` (24 теста)
5. `pnpm run balance` (56% / 3 раунда на ровном тире)
6. `pnpm run perf` (p95 и gzip в бюджете)
7. `node scripts/render-backlog.mjs --check`
8. Проверить `.env` против `.env.example`; секреты только в хранилище.

## Миграции

- Применяются при старте API (`applyMigrations`).
- На staging прогнать на копии БД, затем на основной.
- Проверить `0005_character_equipment` и unique-индекс `dungeon_active_user_idx`.

## Staging

Требуется окружение с Docker и Supabase:

1. Собрать образы API и web: `docker compose --env-file .env.staging -f docker-compose.staging.yml build`.
2. Поднять staging по `docs/runbooks/staging.md`, задать `DATABASE_URL`, `SUPABASE_URL`,
   `SUPABASE_ANON_KEY`, `AUTH_MODE=supabase`.
3. Настроить asymmetric JWT signing keys и redirect URLs staging-домена.
4. Прогнать smoke: login → create world → move → event → dungeon → combat → reload.
5. Проверить CORS и CSP на web-хостинге.
6. Настроить бэкапы: RPO 24 ч, RTO 4 ч; проверить восстановление на копии.

## Релиз

1. Обновить версии пакетов и `CHANGELOG.md`.
2. Собрать артефакты, зафиксировать commit SHA.
3. Поставить тег `v0.1.0` (сделано локально: коммит `35c9438`, тег `v0.1.0`); для remote — `git push --tags`.
4. Задеплоить API → миграции → web.
5. Дымовой сценарий на 5 минут: вход, мир, событие, подземелье, бой, reload.
6. Проверить health/ready и логи без `seed`/тел запросов.

## Откат

- Держать предыдущий образ API и web.
- Миграции только аддитивные; откат кода без отката схемы.
- При деградации БД — восстановить из последнего бэкапа, RTO 4 ч.
- Отключить новый трафик, вернуть предыдущий тег.

## Известные ограничения

- Нет Docker/Supabase staging в текущем окружении: образы и compose не проверены запуском, деплой не выполнен.
- Локальный git-тег `v0.1.0` создан; remote push и CI-деплой требуют репозитория и доступов.
- PvP, групповые бои, лут сундуков подземелья — после MVP.
