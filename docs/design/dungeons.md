# Подземелья — дизайн v1

- Дата: 2026-12-10
- Задачи: `HR-204`, `HR-205`
- Область: MVP, малый мир

## Планировка

Подземелье генерируется детерминированно из `(seed, worldgenVersion, dungeonKey)`. `dungeonKey` — это `event:<q>,<r>` клетки входа.

- 6–9 комнат, граф — дерево: все комнаты достижимы от входа.
- Комната 0 — `entrance`, всегда без монстров.
- Последняя комната — `boss`, 1 усиленный монстр.
- 1–2 тупиковые комнаты становятся `chest` (1 монстр, сундук не тронут).
- Остальные — `normal`, 1 монстр.

Свойства, которые проверяются тестами: детерминизм, связность, наличие входа и босса, количество сундуков.

## Состояние

`dungeon_instances.state` (jsonb) хранит комнаты и `currentRoomId`. Флаги `cleared` и `chestLooted` — часть состояния инстанса, а не мира.

Инварианты:

- у игрока не больше одного активного подземелья на мир (partial unique index `dungeon_active_user_idx`);
- выход возвращает в клетку входа и деактивирует инстанс; выходить можно из entrance или после победы над боссом;
- повторный вход в то же подземелье переиспользует инстанс с сохранённым состоянием;
- переход — только в соединённую комнату; после победы комната `cleared`, после поражения — возврат в entrance;
- после победы над боссом инстанс получает `completed: true`;
- вход/выход/переход/лут/бой увеличивают ревизию мира и пишутся в `command_log`;
- повтор `commandId` возвращает сохранённый результат.

## API

| Метод | Тело | Результат |
|---|---|---|
| `POST /worlds/:id/dungeons/enter` | `commandId`, `expectedRevision`, `eventId` | `{ snapshot, dungeon }` |
| `POST /worlds/:id/dungeons/exit` | `commandId`, `expectedRevision` | `{ snapshot, dungeon }` |
| `POST /worlds/:id/dungeons/move` | `commandId`, `expectedRevision`, `roomId` | `{ snapshot, dungeon }` |
| `POST /worlds/:id/dungeons/loot` | `commandId`, `expectedRevision`, `roomId` | `{ snapshot, dungeon, reward }` |
| `POST /worlds/:id/dungeons/combat/start` | `commandId`, `expectedRevision`, `roomId` | `{ combat, snapshot }` |

`dungeon` содержит `dungeonId`, `eventId`, `entrance`, `currentRoomId`, комнаты (`kind`, `connections`, `monsters`, `cleared`, `chestLooted`) и `active`.

## Правила входа

1. Клетка входа должна содержать событие `dungeon_entrance`.
2. Клетка должна быть исследована (`explored`).
3. Событие не разрешается через `POST /events/:id/resolve` — вход само по себе является переходом; повторный вход разрешён.
4. Мир не двигает игрока при входе; выход ставит его на клетку входа.

## Границы v0.2

- Перемещение, лут, бой и босс реализованы.
- Нет таймеров, нескольких этажей, лута за полную зачистку и отдельного экрана завершения.
- Планировка — дерево, а не лабиринт с циклами.

## Проверка

- `packages/game-domain/test/dungeons.test.ts` — детерминизм, связность, состав комнат.
- `apps/api/test/dungeons.test.ts` — вход, повторный вход, выход, ре-вход, отказ без активного, отказ вне входа.
