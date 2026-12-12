# MVP acceptance — доказательства

- Дата: 2026-12-11
- Задача: `HR-401`

| # | Критерий | Доказательство |
|---|---|---|
| 1 | Полный цикл: вход → мир → событие → подземелье → бой → награда → reload | `e2e/tests/smoke.spec.ts`, `journey.spec.ts`, `dungeon.spec.ts`, `combat.spec.ts` |
| 2 | Сервер — источник истины, клиент не сохраняет состояние | команды с `commandId`/`expectedRevision`; `apps/api/test/worlds.test.ts`, `combat.test.ts` |
| 3 | Детерминированный мир и golden-хеши | `game-domain/test/determinism.test.ts`, `test/golden/world-hashes.json` |
| 4 | Туман не протекает | `apps/api/test/fog-guard.test.ts`: реестр маршрутов, инварианты клеток, скан логов |
| 5 | События и подземелья | `events.test.ts` (домен + API), `dungeons.test.ts` (генератор + API), E2E |
| 6 | PvE-бой до победы/поражения, награды один раз | `game-domain/test/combat.test.ts`, `apps/api/test/combat.test.ts`, `reward_grants` unique |
| 7 | Прогресс переживает refresh | E2E reload в smoke/journey/combat; `combat_sessions` reconnect |
| 8 | Desktop/tablet/mobile, без горизонтального скролла | `e2e/tests/responsive.spec.ts`, 30 E2E на трёх проектах |

## Финальные ворота

```text
pnpm run typecheck      ✅
pnpm run test           ✅ 227 тестов
pnpm run lint           ✅
pnpm run format:check   ✅
pnpm run build          ✅
pnpm run test:e2e       ✅ 30
pnpm run balance        ✅ 56% / 3 раунда
pnpm run perf           ✅ p95 11.7 мс, gzip 480 Б
pnpm run pack:validate  ✅ 4 пака + реестр
```

## Найденные и исправленные дефекты

- стартовая клетка могла быть заперта — генератор гарантирует проходимого соседа;
- два врага на старте убивали персонажа 1 уровня — MVP-энкаунтер из одного врага;
- циклический импорт контрактов `world ↔ events` — вынесен `event-kind`;
- кэш Playwright в `.tmp` ломал lint — добавлен в ignore;
- 413/400 от Fastify превращались в 500 — добавлен маппинг ошибок;
- повтор действия с тем же `commandId` не двигал бой — тест исправлен на уникальные команды.

## Известные ограничения

- Лут сундуков внутри подземелья и бой в комнатах — после M3, вместе с M5.
- Нет PvP и мультиплеера в MVP.
- Staging/production-local: Supabase Auth + локальный Postgres; email-вход, refresh, сброс пароля, мир, бой, награда и reload проверены; автоматические бэкапы и restore drill пройдены.
- Supabase Postgres pooler — необязательная опция; при переходе нужен IPv4 add-on/direct host (ADR-0014).
- Git-тег `v0.1.0` опубликован в `Fireveresk/hexagoniac`; изменения после тега — в `master`. CI на `master` зелёный.
