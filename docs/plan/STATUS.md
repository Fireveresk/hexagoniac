# Статус реализации

- Дата: 2026-12-11
- Веха: **M4 — Hardening & RC** — **закрыта**
- Прогресс M4: **7 из 7 задач**
- Тесты: **243** unit/integration + **30** E2E (desktop, tablet, mobile)
- Общий прогресс бэклога: **61 из 61 задачи (100%)**, **69,5 из 69,5 агент-дней (100%)**

## M5: чек-лист

| Задача | Статус | Доказательство |
|---|---|---|
| HR-501 theme pack и asset pipeline | ✅ | `game-content/assets.ts`: sha256, лимиты, запрет исполняемых; 4 теста |
| HR-502 CLI паков | ✅ | `scripts/packs.mjs`: validate/lint/registry/hash/bundle |
| HR-503 инвариантность темы | ✅ | `theme-invariance.test.ts`: одинаковый доменный хеш под двумя темами |
| HR-504 вторая тема и сценарий | ✅ | `content/themes/ember`, `content/scenarios/ember`, `?theme=ember`; 3 E2E |
| HR-505 реестр паков | ✅ | `content/registry.json`, `registry.ts`: версии, sha256, engineRange; 3 теста |

### Что сделано в M5

- **Asset pipeline:** относительные пути, расширения, лимиты 2 МБ/20 МБ, sha256, запрет исполняемых; проверка ссылок на спрайты/шрифты/локали; fail-closed при старте API.
- **CLI:** `validate`, `lint`, `registry`, `hash`, `hash --write`, `bundle`; одна реализация с серверным загрузчиком.
- **Вторая тема и сценарий:** ember с другой палитрой, локалями и параметрами мира; `?theme=ember` переключает CSS-переменные, палитру рендерера и локали без пересборки; сервер принимает `SCENARIO_DIR`/`THEME_DIR`.
- **Реестр:** 4 пака с версиями, sha256 манифестов и `engineRange`; несовместимый пак или битый хеш роняет старт.
- **Инвариантность:** смена палитры не меняет доменный хеш мира, событий и боя.

## M4: чек-лист

| Задача | Статус | Доказательство |
|---|---|---|
| HR-401 приёмка MVP | ✅ | `docs/qa/mvp-acceptance.md`: 8 критериев с доказательствами |
| HR-402 security review | ✅ | `security.test.ts` (5 тестов), лимит тела, authz-матрица; `docs/qa/security-review.md` |
| HR-403 a11y-аудит | ✅ | клавиатурные ходы, focus trap, reduced motion; `docs/qa/a11y.md` |
| HR-404 staging и бэкапы | ✅ | staging: Supabase Auth + локальный Postgres; compose/nginx/образы, backup+restore drill (`worlds=22, characters=22, migrations=6`) |
| HR-405 перф-бюджеты | ✅ | `pnpm run perf`: p95 11,7 мс, gzip 480 Б; `docs/qa/performance.md` |
| HR-406 документация | ✅ | `docs/player/how-to-play.md`, `docs/onboarding.md`, `docs/runbooks/release.md` |
| HR-407 релиз | ✅ | `v0.1.0` (`ffa0abb`) + `v0.1.1` (production-local, auth refresh); `CHANGELOG.md`, версия 0.1.1 |

### Что сделано в M4

- **Безопасность:** лимит JSON-тела 256 КБ; 413/400 от Fastify больше не превращаются в 500; IDOR-матрица на миры, инвентарь, подземелья, экипировку и бой; fuzz неизвестными полями и битыми UUID; `pnpm audit --prod` — чисто.
- **A11y:** помимо canvas появился `nav` доступных ходов с кнопками координат; модалки удерживают фокус и закрываются Escape; `aria-live` для лога боя; reduced motion уже отключает анимации.
- **Производительность:** `pnpm run perf` измеряет p50/p95 и gzip снапшота; p95 11,7 мс, 480 Б gzip — в бюджете. Ограничение: first interactive и 60 fps не измерены (нет Lighthouse/throttling).
- **Документация:** отчёт приёмки, security/a11y/performance, гайд игрока, онбординг, релизный чеклист и CHANGELOG.
- **Staging/production-local:** Supabase Auth (ES256 JWKS, email-регистрация/логин, refresh, recovery) + локальный Postgres 16. Проверено: мир (19 клеток), бой (+7 золота), reload, авто-refresh в браузере, смена пароля, backup/restore (`worlds=22, characters=22, migrations=6`). Production-local: `docker-compose.prod.yml`, `pg_dump` каждые 24 ч, retention 14 дней, healthcheck свежести, `scripts/restore-drill.ps1`; CSP в nginx. Runbook — `docs/runbooks/production.md`.
- **CI:** GitHub Actions на `master` зелёный: quality (Node 22/24), database migrations, E2E (30), сборка Docker API/web.
- **Блокеры:** нет для local-варианта. Внешний HTTPS-хост, offsite-бэкапы и uptime-мониторинг остаются эксплуатационными задачами.

## M3: чек-лист

| Задача | Статус | Доказательство |
|---|---|---|
| HR-301 боевая спецификация | ✅ | `docs/design/combat.md`: формулы, инициатива, действия, награды |
| HR-302 state machine | ✅ | `game-domain/server/combat.ts`: 8 состояний, терминальные переходы; 10 тестов |
| HR-303 RNG и лог | ✅ | поток `combat`, сериализуемое состояние PRNG, типизированный лог, replay-тест |
| HR-304 серверная сессия | ✅ | `POST /worlds/:id/combat/start`, `POST /combat/:id/action`, `GET /combat/:id`, TTL, 409 |
| HR-305 боевой UI | ✅ | `CombatView`: инициатива, HP, цель, действия, лог, терминальный экран; 3 E2E |
| HR-306 награды и прогрессия | ✅ | XP/золото транзакционно, уникальный `reward_grants`, respawn; 5 API-тестов |
| HR-307 экран персонажа | ✅ | `CharacterPanel`: уровень, XP, HP, атрибуты, золото, экипировка; серверный `equip`; 4 API-теста |
| HR-308 матрица боя | ✅ | победа, поражение, отступление, невалидные действия, replay в unit/API |
| HR-309 баланс-прогон | ✅ | `pnpm run balance`: 5 тиров × 100 боёв, 56% / 3 раунда на ровном тире; числа в scenario pack |

### Что сделано в M3

- **Движок:** чистые функции `createCombat` / `applyCombatAction`; урон `max(1, attack*2 − defense + d2)`, защита режет вдвое, инициатива `speed*10 + d10`. Все числа целые, RNG-состояние хранится в состоянии боя.
- **Ход:** враги автоматически доигрывают до хода игрока; `guarding` снимается в начале следующего хода. `victory`, `defeat`, `retreat` терминальны и не меняются.
- **Сервер:** старт из известного `battle`-события, один активный бой на игрока, `expectedRevision` на каждом действии, TTL 60 минут, повтор `commandId` возвращает сохранённый результат.
- **Награды:** победа начисляет XP/золото в одной транзакции, пишет `reward_grants` с уникальным `combatId`; поражение восстанавливает HP и возвращает в `(0,0)`, не теряя прогресс.
- **MVP-баланс:** один враг на событие; бестиарий 12/18/24 HP, бой 2–4 раунда, босс усилен; `pnpm run balance` — целевой тир 56% / 3 раунда.
- **Боевой UI:** экран с инициативой, HP-барами, выбором цели, атакой/защитой/отступлением и `aria-live`-логом. Терминальный экран показывает награду и «Продолжить». После reload бой восстанавливается через `GET /worlds/:id/combat/active`; E2E побеждает, переживает reconnect и проверяет золото после перезагрузки.
- **Персонаж и экипировка:** миграция `0005` добавляет `characters.equipment`; `POST /worlds/:id/equipment/equip` проверяет владение, запрещает повтор и пересчитывает атрибуты от базы уровня плюс бонусы. Панель персонажа показывает XP, HP, атрибуты, золото, экипировку и инвентарь; доступна с клавиатуры и на 390 px.
- **Баланс:** `pnpm run balance` прогоняет 5 тиров × 100 боёв по числам из scenario pack. Ровный тир: 56% побед при 3 раундах — в целевом диапазоне 55–75% и 3–8.

## M1: чек-лист

| Задача | Статус | Доказательство |
|---|---|---|
| HR-101 генератор мира v1 | ✅ | `game-domain/server/worldgen.ts`: детерминированный террейн, golden-хеш, 8 тестов |
| HR-102 проекция тумана | ✅ | `game-domain/server/fog.ts`: битовая карта, visible/explored, `legalMoves`, 7 тестов |
| HR-103 API миров | ✅ | `apps/api/src/worlds.ts`: создание, список, снапшот; идемпотентность создания |
| HR-104 команда движения | ✅ | транзакция, `command_log`, `expectedRevision`, `409`/`422`; 8 тестов |
| HR-105 hex-рендер Phaser | ✅ | `@hexrealms/game-renderer`: Phaser 4.2.1, culling, камера, палитра из темы; 5 тестов математики |
| HR-106 ввод и reconcile | ✅ | клик по `legalMoves`, отправка команды, откат при `409`; E2E-ход |
| HR-107 HUD и туман | ✅ | HUD позиции/ревизии/ходов, легенда тумана, мобильная вёрстка |
| HR-108 auth-эндпоинты | ✅ | register/login/refresh/logout через `AuthPort`, локальный и Supabase адаптеры; 8 тестов |
| HR-109 bootstrap API и экран миров | ✅ | `/me`, список, «Продолжить», время последнего входа |
| HR-110 fog-guard | ✅ | реестр из 10 маршрутов, инварианты клеток, скан логов; 3 теста |
| HR-111 determinism-suite | ✅ | golden-файл из 3 миров, независимость потоков; 5 тестов |
| HR-112 responsive-матрица | ✅ | canvas на весь вьюпорт, нет горизонтального скролла; 3 E2E |
| HR-113 экраны входа и регистрации | ✅ | `LoginPage`: вход через локальный адаптер, сессия в localStorage |
| HR-114 экран миров | ✅ | список, создание, «Продолжить последний мир» |
| HR-115 панель инвентаря | ✅ | золото и предметы, обновление после награды |

### Что сделано в M1

- **Мир:** диск r=12, 469 клеток, пять типов террейна; центр всегда проходим. Генерация — целочисленный value-noise по seed и `worldgenVersion`, без `Math.random`. Golden-хеш `5790728…a5ffda` фиксирует результат.
- **Смесь террейна** для `seed-1`: plains 370, hills 43, water 43, forest 13, mountain 0. Числа настраиваются дизайнером, но изменение требует нового `worldgenVersion`.
- **Туман:** `explored` — битовая карта по каноническому обходу диска; `visible` — радиус 2; проекция отдаёт только `explored ∪ visible` и `legalMoves` без скрытого террейна. Неизвестные клетки отсутствуют в ответе.
- **API миров:** `POST /worlds` (seed генерируется сервером и не возвращается), `GET /worlds`, `GET /worlds/:id`. Создание идемпотентно по `commandId` через `world_creations`.
- **Движение:** `POST /worlds/:id/move` в транзакции: блокировка строки мира, проверка `expectedRevision`, проверка `legalMoves`, обновление `explored`, инкремент ревизии, запись в `command_log`. Повтор команды возвращает сохранённый снапшот; чужая ревизия — `409`, нелегальный шаг — `422`.
- **PGlite в API:** dev/тесты работают на PGlite, production требует `DATABASE_URL` (ADR-0013). Миграции применяются при старте.
- **Проверено HTTP-прогоном:** мир и ход пережили перезапуск API — ревизия 1, позиция `1,0`, 24 открытые клетки, мир виден в списке.
- **Рендерер:** обёртка Phaser 4.2.1 без React. Рисует только видимые клетки (culling), поддерживает drag-pan, wheel-zoom и pinch, клик по гексу отдаёт координаты. Цвета террейна и тумана берутся из `content/themes/default`.
- **Клиент:** экран миров с созданием и «Продолжить», экран мира с HUD (позиция, ревизия, число ходов), клик по легальной клетке → команда → снапшот; при `409` снапшот перезагружается. Phaser вынесен в ленивый чанк.
- **E2E:** сценарий «вход → создание мира → ход → F5» проходит на desktop, tablet и mobile.
- **Fog-guard:** реестр маршрутов собирается через `onRoute`; тест падает при добавлении маршрута без ревью. Каждая клетка проверяется на видимость (≤2 от позиции) или исследованность (≤2 от любой посещённой точки); `legalMoves` — ровно соседи; логи не содержат `seed`, клеток и `explored`.
- **Determinism-suite:** golden-файл с хешами трёх миров; проверено, что бой и события не влияют на генерацию мира и лут.
- **Responsive:** canvas занимает вьюпорт, горизонтального скролла нет на 390/834/1440.
- **Auth-эндпоинты:** `POST /auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout` через `AuthPort`. Локальный адаптер хранит scrypt-хеши в памяти и выпускает access+refresh JWT; Supabase-адаптер работает через REST (`signup`, `token?grant_type=`, `logout`). Пароли не логируются, ошибки входа не различают «нет пользователя» и «неверный пароль».

## M2: чек-лист

| Задача | Статус | Доказательство |
|---|---|---|
| HR-201 таблица событий | ✅ | `docs/design/events.md`, `EVENT_TABLE`: 4 типа, шанс 9%, веса |
| HR-202 размещение и раскрытие | ✅ | `game-domain/server/events.ts`, интеграция в проекцию тумана; 9 тестов |
| HR-203 разрешение события | ✅ | `POST /events/:id/resolve`: награды, `world_events`, идемпотентность; 6 тестов |
| HR-204 генератор подземелья | ✅ | `game-domain/server/dungeons.ts`: дерево 6–9 комнат, босс, 1–2 сундука, переходы/лут/clear; 9 тестов |
| HR-205 жизненный цикл подземелья | ✅ | enter/exit, один активный инстанс, ре-вход с сохранением; 6 тестов |
| HR-206 сцена подземелья | ✅ | `DungeonRenderer`, `GET /dungeons/active`, переключение мира/подземелья; E2E |
| HR-207 scenario pack | ✅ | strict-схема, allowlist-границы, `content/scenarios/default`, fail-closed старт; 4 теста + API-тест |
| HR-208 инвентарь | ✅ | `GET /inventory`, панель с золотом и предметами; тест награды |
| HR-209 модальные окна | ✅ | модалка события с focus trap, Escape и mobile bottom-sheet |
| HR-210 E2E полного цикла | ✅ | награда и подземелье переживают reload на трёх вьюпортах; 6 E2E |

### Что сделано в M2

- **События:** четыре типа (`treasure`, `chest`, `dungeon_entrance`, `battle`) с весами 1/3/1/4. Шанс 9% на проходимую клетку, ожидаемо ≈42 события на малый мир.
- **Размещение:** чистая функция от `(seed, worldgenVersion, q, r)` через отдельный поток `events`; старт и непроходимый террейн исключены. В БД координаты не пишутся — только факт разрешения (появится в `HR-203`).
- **Раскрытие:** событие попадает в снапшот только если клетка в `explored ∪ visible`; неизвестные события не сериализуются. Идентификатор `event:<q>,<r>` стабилен.
- **Проверка:** детерминизм, границы диска, отсутствие событий на воде/горах и в центре, распределение типов, скрытие дальних событий.
- **Разрешение:** известное событие `treasure`/`chest` выдаёт детерминированную награду (золото 10–25 или 5–15 + предмет), пишется в `character.gold`, `inventory_items` и `world_events` в одной транзакции. Событие исчезает из снапшота; повтор `commandId` возвращает сохранённый результат, второй `commandId` — `409 EVENT_RESOLVED`. `battle` и `dungeon_entrance` отвечают `409 EVENT_UNAVAILABLE` до своих задач.
- **Миграция:** `0003_character_gold` добавляет `characters.gold`; снапшот персонажа теперь содержит золото.
- **Подземелья:** генератор строит дерево из 6–9 комнат с входом, боссом и 1–2 сундуками; всё достижимо. `POST /dungeons/enter` требует известный `dungeon_entrance`, создаёт или реактивирует инстанс; `exit` возвращает на клетку входа. Один активный инстанс на игрока (partial unique index), состояние комнат сохраняется, ре-вход переиспользует `dungeonId`. Вход/выход — транзакции с ревизией и `command_log`.
- **Сцена подземелья:** отдельный Phaser-рендерер рисует граф комнат, текущую комнату и маркеры (`E`/`B`/`C`); веб переключает карту мира на подземелье и обратно, `GET /dungeons/active` восстанавливает состояние после reload. E2E проходит вход и выход на трёх вьюпортах.
- **События в UI:** маркеры событий на гексах, модальное окно с действием (`treasure`/`chest` — открыть, `dungeon_entrance` — войти, `battle` — заглушка), focus trap, Escape и закрытие по фону.
- **Инвентарь:** `GET /worlds/:id/inventory` отдаёт золото и стопки предметов; панель обновляется после награды.
- **Надёжность:** генератор гарантирует хотя бы один проходимый сосед на старте; мир и события кэшируются на сервере по `worldId`; rate limit вынесен в `RATE_LIMIT_MAX`.
- **Scenario pack:** strict-манифест с allowlist-границами, дефолтный пак задаёт радиус мира, шанс/веса событий, награды и параметры подземелья. Битый пак роняет старт API; есть тест на это.
- **E2E полного цикла:** награда за сундук, вход в подземелье, выход и reload проверяются на desktop/tablet/mobile. Сундук подземелья и бой внутри — вместе с M3.

## Ворота G1 — пройдены

Демо «вошёл → походил → F5» подтверждено Playwright: 12 тестов на desktop/tablet/mobile. Утечки тумана в проверенных ответах нет.

## M0: завершён

| Задача | Статус | Доказательство |
|---|---|---|
| HR-001 ADR-пакет | ✅ | `docs/adr/0001…0013`, индекс с покрытием MD-01…MD-25 |
| HR-002 каркас монорепо | ✅ | pnpm workspaces, lockfile, `.nvmrc`, `.gitignore` |
| HR-003 общие конфиги | ✅ | `packages/config`: tsconfig, ESLint, Prettier, Vitest |
| HR-004 контракты | ✅ | `packages/game-contracts`, протокол 0.2.0, 12 тестов |
| HR-005 домен | ✅ | гекс, PRNG, канонический хеш, 22 теста |
| HR-006 БД и миграции | ✅ | `packages/game-db`, PGlite + pg, 5 тестов |
| HR-007 API | ✅ | Fastify, auth, envelope, rate limit, 11 тестов |
| HR-008 web | ✅ | React 19 + Vite + Tailwind, сборка 113 КБ gzip |
| HR-009 CI | ✅ | quality (22/24), database (PGlite), e2e (Playwright) |
| HR-010 документы | ✅ | `AGENTS.md`, `docs/architecture.md`, runbook |
| HR-011 агенты и навыки | ✅ | 8 профилей `.codex/agents`, 8 навыков `.agents/skills` |
| HR-012 модель угроз | ✅ | `docs/security/threat-model.md` |
| HR-013 Playwright | ✅ | `e2e/`, 6 тестов на трёх вьюпортах, Chromium 1255 |
| HR-014 тема и локали | ✅ | `content/themes/default`, `@hexrealms/game-content`, 5 тестов |
| HR-015 AuthPort | ✅ | локальный RS256/JWKS и Supabase-адаптер |

## Ворота G0

**Пройдены.** Контракты заморожены; протокол `0.4.0` (аддитивные auth-схемы и коды ошибок). Правило аддитивной эволюции соблюдается (ADR-0008).

## Что закрыто в последнем шаге

- **HR-014:** тема и локали вынесены в `content/themes/default`; веб импортирует локали оттуда, а не держит копию. `@hexrealms/game-content` валидирует пак, запрещает ключи механики (`damage`, `hp`, `cost`…) и проверяет совпадение ключей локалей.
- **HR-013:** Playwright поднимает API и Vite через `webServer`, вход через локальный адаптер, три проекта (desktop/tablet/mobile), тестовый мост только в dev. 6 тестов, 7,1 с.
- **HR-011:** 8 профилей агентов с ответственностью, входами/выходами, критериями и ограничениями; 8 навыков с предусловиями, шагами, проверкой и инвариантами.

## Проверка

```powershell
$env:COREPACK_HOME = Join-Path $PWD '.corepack'
$env:PATH = (Join-Path $PWD '.tools\bin') + ';' + $env:PATH

pnpm.cmd install --frozen-lockfile --ignore-scripts
pnpm.cmd run typecheck
pnpm.cmd run test          # 10 файлов, 65 тестов
pnpm.cmd run lint
pnpm.cmd run format:check
pnpm.cmd run build
node scripts/render-backlog.mjs --check
```

Сборка веба: основной чанк 367,85 КБ (114,53 КБ gzip), Phaser-чанк `WorldPage` 1 394 КБ (374,44 КБ gzip) — грузится лениво только при входе в мир.

E2E (требует загруженного Chromium):

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path $PWD '.playwright-browsers'
pnpm.cmd run test:e2e      # 30 passed
```

## v0.24 Biome Ambience

- ambient по биому;
- пульс маркеров врагов;
- 243 unit/integration + 30 E2E.

## v0.23 Atmosphere

- ambient-фон;
- hit-звук и shake карточки;
- 243 unit/integration + 30 E2E.

## v0.22 Audio & Feedback

- WebAudio SFX;
- mute в localStorage;
- анимации активного бойца/HP/лога;
- 243 unit/integration + 30 E2E.

## v0.21 Roaming Enemies

- 3 врага на мир, детерминированный спавн;
- движение после хода игрока;
- только видимые враги в снапшоте;
- бой по клику/списку, победа убирает врага;
- 243 unit/integration + 30 E2E.

## v0.20 Equipment Comparison

- inventory `equipmentBonuses`;
- бонусы предметов отображаются до экипировки;
- 240 unit/integration + 30 E2E.

## v0.19 Resistances

- chainmail/Frostbound — bleed resistance 1;
- tower-shield/Frostbound — poison resistance 1;
- скелет resist bleed 1, тролль resist poison 1;
- 239 unit/integration + 30 E2E.

## v0.18 Poison

- паук накладывает poison 2;
- яд тикает в начале хода, лог `poison`;
- second wind очищает bleed/poison;
- 238 unit/integration + 30 E2E.

## v0.17 Bleed

- `silver-dagger` накладывает bleed 2;
- 1 урон в начале хода цели, лог `bleed`;
- Second wind очищает статус;
- 237 unit/integration + 30 E2E.

## v0.16 Equipment Sets

- комплект `frostbound` (+1 атака/+1 защита);
- бонус отображается в панели персонажа;
- панель комнаты подземелья снизу, `DungeonView` учитывает insets;
- легенда E/B/C перенесена в панель комнаты;
- 236 unit/integration + 30 E2E.

## v0.15 Map UX

- свободная камера (pan/zoom) и кнопка `Center`;
- панель «События рядом» — сворачиваемая кнопка со счётчиком;
- исправлен тёмный кадр карты после боя;
- на узком экране панель событий уходит под многострочный HUD;
- враги — красные ромбы, бой открывается из панели/маркера;
- production: backup, smoke и API `0.15.2`;
- 235 unit/integration + 30 E2E.

## v0.14 Ambush

- событие `ambush` с групповым боем;
- 235 unit/integration + 30 E2E.

## v0.13 Second Wind

- `second_wind` лечит 4 HP с кулдауном 4;
- production: backup, миграция `0007`, smoke и API `0.13.0`;
- 234 unit/integration + 30 E2E.

## v0.12 Bestiary & Loot

- новые враги: разбойник, скелет;
- новые предметы: `elven-bow`, `silver-dagger`, `tower-shield`;
- расширены сундуки и лавка;
- 233 unit/integration + 30 E2E.

## v0.11 Frost & Shrine

- тема/сценарий `frost`;
- событие `shrine` лечит до 5 HP;
- `cleave` бьёт всех врагов, кулдаун 3;
- production: backup, smoke и offsite-копия проверены;
- 233 unit/integration + 30 E2E.

## v0.10 Deployment Hardening

- offsite-копия бэкапов и sha256-проверка;
- HTTPS-конфиг nginx + compose override;
- runbook `docs/runbooks/https-offsite.md`;
- production: backup, миграция `0007`, smoke и offsite-копия проверены;
- 231 unit/integration + 30 E2E.

## v0.9 Quest NPC

- NPC «Старейшина» с диалогом и контрактом `elder_hunt`;
- статус `available` до принятия, прогресс только после accept;
- `POST /worlds/:id/quests/:questId/accept`, UI-панель NPC;
- 231 unit/integration + 30 E2E.

## v0.8 Boss Mechanics

- босс впадает в ярость ниже 50% HP: +1 атака, метка `Enraged`;
- лог фиксирует `enrage`, UI показывает босса/ярость;
- 229 unit/integration + 30 E2E.

## v0.7 Combat Abilities

- `power_strike` с уроном ×1.5 и кулдауном 2 хода;
- кулдаун сохраняется в состоянии боя и отображается в UI;
- 228 unit/integration + 30 E2E.

## v0.6 Enemy Groups

- групповые комнаты подземелья: 2 ослабленных врага;
- выбор цели и агрегированные награды;
- 227 unit/integration + 30 E2E.

## v0.5 Quests & Goals

- `GET /worlds/:id/quests`, `POST /worlds/:id/quests/:questId/claim`;
- квесты: первая победа, завершение подземелья, 100 заработанного золота;
- прогресс сохраняется в `characters.quests`; награды выдаются один раз;
- UI-панель квестов;
- production: backup, миграция `0007`, smoke и quest UI проверены;
- 226 unit/integration + 30 E2E.

## v0.4 Merchant & Economy

- `GET /worlds/:id/shop`, `POST /worlds/:id/shop/buy`;
- каталог: 2 травы, 4 единицы экипировки;
- покупка списывает золото, расходники стакаются, экипировка не покупается повторно;
- UI-панель лавки;
- 221 unit/integration + 30 E2E.

## v0.3 Content & Progression

- новые предметы: `steel-sword`, `chainmail`, `greater-healing-herb`;
- новые враги: волк, тролль; босс — усиленный тролль;
- завершение подземелья и ограничение выхода;
- 219 unit/integration + 30 E2E.

## v0.2 Dungeon & Combat Depth

Основная часть реализована:

- миграция `0006_dungeon_combat` (`combat_sessions.dungeon_id/room_id`);
- переходы по комнатам (`POST /worlds/:id/dungeons/move`), сундуки
  (`/dungeons/loot`), бой в комнате/босс (`/dungeons/combat/start`);
- UI: панель комнаты, переходы, «Открыть сундук», «В бой», статусы `cleared/chestLooted`;
- `healing-herb` используется через `POST /worlds/:id/inventory/use`, HP сохраняется после
  отступления;
- бой масштабируется по уровню, босс усилен; базовый бестиарий 12/18/24 HP — 2–4 раунда;
- локализованы названия предметов, врагов и действий в бою;
- переключатели RU/EN и темы на экране миров;
- 213 unit/integration + 30 E2E, staging/production-прогоны; отчёт — `docs/qa/v0.2-verification.md`.

Основная часть v0.2 закрыта. Осталось опционально: отдельный модальный экран завершения
(сейчас сообщение в панели) и эксплуатация (HTTPS/offsite).

## Следующее

- внешний HTTPS-домен и offsite-бэкапы;
- наполнение контентом: новые сценарии/события/предметы;
- PvP/кооператив — отдельная фаза.

Production-local БД и автоматические бэкапы готовы; refresh-токены и сброс пароля реализованы.

## Ограничения среды

- Docker Desktop установлен; production-local Postgres и backup-сервис проверены.
- Vite/esbuild и Playwright локально требуют spawn; в CI этого ограничения нет.
- pnpm — локально через corepack; `node_modules` с `node-linker=hoisted`.
- GitHub-репозиторий `Fireveresk/hexagoniac`; backlog остаётся файлами (D-05), GitHub issues не импортированы.
