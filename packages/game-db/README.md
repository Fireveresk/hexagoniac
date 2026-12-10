# @hexrealms/game-db

Схема Drizzle и forward-only миграции. Общие для PGlite (dev/CI) и Supabase Postgres (staging/production), см. `docs/adr/0013-pglite-for-dev-and-ci.md`.

## Таблицы

`users`, `worlds`, `world_players`, `characters`, `world_events`, `dungeon_instances`, `combat_sessions`, `reward_grants`, `inventory_items`, `command_log`.

Инварианты на уровне БД:

- `users.auth_sub` уникален, без FK на схему `auth`;
- `world_players.explored` — `bytea` с битовой картой;
- `command_log(world_id, command_id)` уникален — идемпотентность команд;
- `reward_grants.combat_id` уникален — награда за бой один раз;
- `characters(world_id, user_id)` и `inventory_items(character_id, item_key)` уникальны.

## Миграции

SQL лежит в `src/migrations.ts` массивом `MIGRATIONS`. Правила:

1. Только добавление нового элемента в конец массива.
2. Существующие миграции не редактируются.
3. Id в формате `NNNN_snake_case`, строго возрастает.

```ts
import { applyMigrations } from '@hexrealms/game-db';
import { createPgliteMigrationDatabase } from '@hexrealms/game-db/pglite';
import { PGlite } from '@electric-sql/pglite';

const pg = new PGlite();
await applyMigrations(createPgliteMigrationDatabase(pg));
```

Повторный вызов идемпотентен: применяются только новые миграции, статус — `migrationStatus(db)`.

## Postgres вручную

Если Docker доступен:

```powershell
docker compose up -d postgres
# DATABASE_URL=postgresql://hexrealms:hexrealms@127.0.0.1:5432/hexrealms
```

Для staging/production используется `createPgMigrationDatabase(pool)` из `@hexrealms/game-db/pg`.

## Проверка

```powershell
pnpm exec vitest run packages/game-db/test
```

Тесты поднимают PGlite в памяти, применяют миграции, проверяют таблицы, bytea и уникальные ограничения.
