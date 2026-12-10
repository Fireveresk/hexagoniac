# Scenario packs — дизайн v1

- Дата: 2026-12-11
- Задача: `HR-207`
- Пак по умолчанию: `content/scenarios/default/scenario.json`

## Манифест

```json
{
  "id": "default",
  "kind": "scenario",
  "schemaVersion": "1.0.0",
  "engineRange": ">=0.1.0 <1.0.0",
  "parameters": { "...": "..." },
  "assets": []
}
```

Схема — strict: неизвестные ключи, включая любые исполняемые поля, отклоняются. Манифест переиспользует `PackManifestSchema` из контрактов, поэтому `assets` — только относительные пути с хешами.

## Allowlist параметров

Пак может менять только эти значения; у каждого есть жёсткие границы.

| Параметр | Границы |
|---|---|
| `world.radius` | 6…20 |
| `events.chancePerMille` | 0…300 |
| `events.weights.<kind>` | 0…20, сумма > 0 |
| `dungeon.minRooms` / `maxRooms` | 4…12, `maxRooms ≥ minRooms` |
| `dungeon.chestCount` | 0…4 |
| `rewards.*GoldMin/Max` | 0…200, `max ≥ min` |
| `combat.tiers[5].enemyHp` | 10…100 |
| `combat.tiers[5].enemyAttack` | 1…15 |
| `combat.tiers[5].enemyDefense` | 0…10 |
| `combat.tiers[5].enemySpeed` | 1…15 |

## Fail-closed

`loadScenarioPack(directory)` читает `scenario.json`, валидирует и возвращает манифест. `buildApp` загружает пак **до** создания БД и маршрутов: любая ошибка валидации роняет старт, сервер не поднимается «наполовину».

Тест `apps/api/test/scenario.test.ts` подсовывает пак с полем `script` и проверяет, что `buildApp` отклоняет запуск.

## Что применяется

- шанс и веса событий;
- диапазоны золота за `treasure`/`chest`;
- радиус мира при создании;
- число комнат и сундуков подземелья;
- пять тиров врагов для баланс-прогона (`pnpm run balance`).

Остальные параметры пака (ассеты, будущие биомы) добавляются только через расширение схемы и ADR.

## Границы MVP

- `engineRange` проверяется по формату, но не сравнивается с версией движка по semver — это появится вместе с версионированием паков.
- Нет горячей перезагрузки пака: смена файла требует рестарта.
- Пак не может добавлять новые типы событий или механики — только числа из allowlist.

## Проверка

- `packages/game-content/test/scenario.test.ts` — загрузка, неизвестные поля, выход за границы, нулевые веса, перевёрнутый диапазон комнат.
- `apps/api/test/scenario.test.ts` — fail-closed старт.
- `apps/api/test/events.test.ts`, `apps/api/test/dungeons.test.ts` — поведение с параметрами пака по умолчанию.
