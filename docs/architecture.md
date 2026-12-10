# Архитектура HEXREALMS

- Версия: 0.1
- Дата: 2026-12-10
- Статус: соответствует ADR-0001…0013; реализованы `game-contracts`, `game-domain`, `game-db`, `game-content`, `game-renderer`, `apps/api`, `apps/web` с hex-картой и движением.

## 1. Контекст и границы

Браузерная 2D RPG: гексагональный мир, туман войны, события, подземелья, пошаговый бой. MVP — соло. Асинхронный кооператив появится в Phase 4 и не должен требовать переписывания домена.

Ключевой принцип: **игровая логика отделена от представления, контента, БД и сети**. Смена темы не меняет механику; клиент не является источником истины.

## 2. Слои

```
┌─────────────────────────────────────────────┐
│ apps/web  (React + Tailwind, оболочка UI)  │
│   packages/game-ui        React HUD         │
│   packages/game-renderer  Phaser 4.2.1      │
│   (гекс-карта и граф подземелья)            │
│   packages/game-domain/hex  (client-safe)   │
└───────────────┬─────────────────────────────┘
                │ HTTP + JSON (game-contracts)
┌───────────────▼─────────────────────────────┐
│ apps/api  (Fastify, авторитетный сервис)    │
│   auth/AuthPort → local | supabase          │
│   rate limit, envelope, requestId           │
│   packages/game-domain/server (worldgen,    │
│   events, combat, PRNG-потоки)              │
└───────────────┬─────────────────────────────┘
                │ Drizzle (транзакции)
┌───────────────▼─────────────────────────────┐
│ PostgreSQL (Supabase)                       │
│   public: users, worlds, world_players,     │
│   characters, exploration, events, dungeons,│
│   combat, rewards, inventory, command_log   │
│   auth: управляется Supabase, без FK        │
└─────────────────────────────────────────────┘

content/  — theme и scenario packs (JSON + assets, без кода)
```

## 3. Правила зависимостей

| Пакет | Может импортировать | Запрещено |
|---|---|---|
| `game-domain/hex` | ничего | React, Phaser, БД, сеть, `node:crypto` |
| `game-domain/server` | `node:crypto` | React, Phaser, БД, сеть |
| `game-contracts` | `zod` | домен, приложения |
| `apps/api` | contracts, domain/server, Fastify, Drizzle | React, Phaser |
| `game-renderer` | domain/hex, contracts | domain/server, React |
| `game-ui`, `apps/web` | contracts, domain/hex | domain/server, БД |

Правило проверяется ESLint (`simple-import-sort`, `no-restricted-imports`, запрет `Math.random`/`Date` в домене). Нарушение — ошибка сборки, а не замечание.

## 4. Поток команды

```
Клиент: команда { commandId, expectedRevision, ... }
   │
   ▼
API: аутентификация (AuthPort.verify)
   │
   ▼
Транзакция:
   проверка expectedRevision ──нет──► 409 REVISION_CONFLICT
   │ да
   поиск commandId в command_log ──есть──► вернуть сохранённый результат
   │ нет
   домен применяет команду (чистая функция)
   │
   запись нового состояния + command_log + автосейв
   │
   проекция: только explored ∪ visible + legalMoves
   ▼
Клиент: снапшот; предсказание откатывается при расхождении
```

Инварианты:

- одна команда — одна транзакция;
- повтор `commandId` не применяет эффект дважды;
- устаревшая ревизия отклоняется;
- скрытые данные не сериализуются ни на одном шаге.

## 5. Аутентификация

`AuthPort` — единственная точка доступа к IdP:

- **local** (dev/CI): RS256-ключи в памяти, локальный JWKS `/auth/jwks`, `POST /auth/dev-login`, auto-confirm;
- **supabase** (staging/production): проверка по JWKS проекта, `iss = <url>/auth/v1`, `aud = authenticated`.

Проверка токена едина для обоих режимов: подпись, `iss`, `aud`, `exp`. Пользователь приложения — `users.auth_sub`; внешние ключи в `auth` не используются. Локальный адаптер в production запрещён при старте (ADR-0007). Эндпоинты `POST /auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout` работают через `AuthPort`; локальный адаптер хранит scrypt-хеши в памяти, Supabase — через REST.

## 6. Домен и детерминизм

- Гекс: аксиальные `q,r`, кубическое расстояние, канонический диск (469 / 2 791 / 10 981).
- Мир: целочисленный value-noise по `seed` и `worldgenVersion`, пять типов террейна, golden-хеш.
- События: детерминированное размещение от `(seed, version, q, r)` через поток `events`; клиенту раскрываются только на известных клетках. Разрешение наград (`treasure`, `chest`) идёт транзакцией с `world_events`, `inventory_items` и `command_log`.
- Подземелья: детерминированное дерево комнат от `(seed, version, dungeonKey)`; один активный инстанс на игрока, состояние комнат в `dungeon_instances.state`, вход/выход — транзакции с ревизией.
- Сценарий: strict-пак `content/scenarios/default/scenario.json` с allowlist-границами; загружается и валидируется до старта API, битый пак роняет запуск.
- Бой: детерминированный state machine в домене, RNG-поток `combat` с сериализуемым состоянием; серверная сессия в `combat_sessions`, награда — `reward_grants` с уникальным `combatId`.
- Туман: `explored` — битовая карта, `visible` — радиус 2, проекция только `explored ∪ visible` + `legalMoves`.
- PRNG: xoshiro128\*\*, seed потока `SHA-256(seed | worldgenVersion | purpose | streamId)`.
- Потоки: `worldgen`, `events`, `combat`, `loot` — независимы.
- Хеш состояния: каноническая сериализация (сортировка ключей, только целые числа).
- Мир выводится из `seed` + `worldgenVersion`; в БД — только дельты.

## 7. Данные

Реализовано в `packages/game-db`: Drizzle-схема и forward-only SQL-миграции, общие для PGlite (dev/CI) и Supabase Postgres (production), см. ADR-0013. Целевые таблицы: `users`, `worlds`, `world_players` (`explored bytea`), `characters`, `world_events`, `dungeon_instances`, `combat_sessions`, `reward_grants` (`unique(combat_id)`), `inventory_items`, `command_log` (`unique(world_id, command_id)`). Миграции применяются раннером `applyMigrations` в транзакциях и идемпотентны.

## 8. Контент-паки

JSON + ассеты, без исполняемого кода. `ThemePack` не содержит игровых чисел; `ScenarioPack` меняет только параметры из allowlist с границами. Манифест: `schemaVersion`, `engineRange`, sha256 ассетов. Сервер валидирует паки при старте и работает fail-closed (ADR-0009).

## 9. Ошибки и наблюдаемость

Единый конверт `{ ok, data | error, requestId, serverTime, protocolVersion }`, закрытый enum кодов. `requestId` — UUID на запрос, pino-логи без тел запросов и скрытых данных. `/health` и `/ready` не требуют аутентификации.

## 10. Тестирование

- Vitest: домен и контракты (golden-векторы), API через `inject`.
- Playwright: E2E через `window.__HEXREALMS__`, только dev/test.
- Отдельные guard-тесты: утечка тумана, детерминизм, клиентский бандл без `game-domain/server`.

## 11. Решения

Детали и альтернативы — `docs/adr/README.md`. Изменение архитектуры оформляется ADR до кода.
