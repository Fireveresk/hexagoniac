# Onboarding разработчика

## Что это

HEXREALMS — модульная браузерная 2D RPG: pnpm-монорепо, TypeScript, React/Vite,
Phaser 4.2.1, Fastify, Drizzle + PGlite (dev/CI) / Postgres (production).

## Быстрый старт

```powershell
corepack pnpm install --frozen-lockfile
pnpm run build
pnpm run test
pnpm run dev        # API + web, если настроены переменные
```

Точные шаги для Windows и ограниченных окружений — `docs/runbooks/dev-setup.md`.

## Где что лежит

| Путь | Назначение |
|---|---|
| `apps/api` | Fastify, auth, мир, события, подземелья, бой |
| `apps/web` | React-экраны, HUD, боевой UI, панели |
| `packages/game-contracts` | Zod-схемы протокола и ошибки |
| `packages/game-domain` | Чистый детерминированный домен (hex, worldgen, бой) |
| `packages/game-renderer` | Phaser-рендереры гексов и подземелья |
| `packages/game-db` | Drizzle-схема и миграции |
| `packages/game-content` | Тема, локали, scenario pack |
| `content/` | JSON-контент без кода |
| `e2e/` | Playwright-сценарии |

## Как добавить событие

1. Опишите тип и веса в `docs/design/events.md` и `packages/game-domain/src/server/events.ts`.
2. Обновите контракты (`EventKindSchema`) — только аддитивно.
3. Добавьте размещение/раскрытие и тест на детерминизм.
4. Если нужна награда — транзакция в `apps/api/src/worlds.ts`, запись `world_events`.
5. Клиент: маркер в `HexRenderer`, ветка в модалке `WorldPage`.
6. E2E: сценарий в `e2e/tests/`.

## Как изменить баланс

Числа тиров лежат в `content/scenarios/default/scenario.json` → `combat.tiers`.
После `pnpm run build` запустите `pnpm run balance`: 5 тиров × 100 боёв, отчёт
по win-rate и раундам. Не меняйте числа без прогона.

## Контракты

До 1.0 — только аддитивные изменения с minor-bump `PROTOCOL_VERSION`.
Новый формат сначала появляется в `game-contracts`, потом у потребителей.

## Правила

- Сервер — источник истины, клиент не сохраняет состояние.
- `seed`, скрытые клетки и события не логируются и не отдаются клиенту.
- В `game-domain` нет `Math.random`, `Date` и плавающей точки в состоянии.
- В паках только JSON и ассеты, без исполняемого кода.
- `build`, `test`, `lint`, `format:check` — обязательные ворота.
