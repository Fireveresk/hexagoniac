# AGENTS.md

Правила работы в репозитории HEXREALMS. Обязательны для людей и агентов. При конфликте с `docs/adr/` — побеждает ADR, затем этот файл.

## 1. Источники истины

| Что                       | Где                                                     |
| ------------------------- | ------------------------------------------------------- |
| Архитектурные решения     | `docs/adr/0001…0013`                                    |
| Аудит и открытые риски    | `docs/plan/ARCHITECTURE_AUDIT.md`                       |
| План MVP и ворота         | `docs/plan/MVP_PLAN.md`                                 |
| Задачи и критерии приёмки | `docs/plan/backlog.json` → `docs/plan/GITHUB_ISSUES.md` |
| Текущий статус            | `docs/plan/STATUS.md`                                   |
| Контракты протокола       | `packages/game-contracts`                               |
| Домен                     | `packages/game-domain`                                  |

Спецификация продукта живёт вне репозитория; её решения уже перенесены в ADR и план.

## 2. Роли и владение файлами

| Путь                           | Владелец                              | Ревьюер             |
| ------------------------------ | ------------------------------------- | ------------------- |
| `packages/game-domain`         | gameplay-engineer                     | game-designer       |
| `packages/game-contracts`      | game-director (единственный редактор) | backend-multiplayer |
| `packages/game-db`, `apps/api` | backend-multiplayer                   | qa-security         |
| `packages/game-renderer`       | ui-ux                                 | gameplay-engineer   |
| `packages/game-ui`, `apps/web` | ui-ux                                 | qa-security         |
| `content/*`                    | art-pipeline                          | game-designer       |
| `e2e/`, security-тесты         | qa-security                           | game-director       |
| `.github`, Docker, окружения   | devops-release                        | backend-multiplayer |

Правило: **два агента не редактируют один файл одновременно**. Изменение контракта предлагает владелец области, вносит Game Director.

## 3. Обязательные правила

1. **Сервер — источник истины.** Клиент может предсказывать, но не сохранять. Любое расхождение откатывается к снапшоту.
2. **Туман не протекает.** Скрытые клетки, события и `seed` не попадают в ответы, логи и телеметрию. Клиент не импортирует `game-domain/server`.
3. **Детерминизм.** В `game-domain` запрещены `Math.random`, `Date` и плавающая точка в формулах состояния. RNG — только через потоки.
4. **Контракты до кода.** Меняешь формат — сначала `game-contracts`, потом потребители. До 1.0 только аддитивные изменения с minor-bump.
5. **Никакого исполняемого кода в паках.** Только JSON и ассеты с относительными путями и хешами.
6. **Один ADR — одно решение.** Новое архитектурное решение оформляется ADR до реализации.
7. **Мобильность обязательна.** UI-изменение проверяется на 390 px и скриншотится в задаче.
8. **Секреты не в репозитории.** Только env и секреты CI/хостинга.

## 4. Рабочий процесс

1. Взять задачу из backlog (P0 в текущей вехе — первой).
2. Если меняется контракт — согласовать схему и обновить `game-contracts`.
3. Реализовать, покрыть тестами на границе (unit + integration).
4. Прогнать локальные ворота (см. §6).
5. Отчёт по задаче: изменённые файлы, тесты, допущения, риски.
6. Ревью независимым агентом или человеком; QA проверяет приёмку.

## 5. Definition of Done

- Код соответствует контрактам и ADR.
- `build`, `test`, `lint`, `format:check` зелёные.
- Есть тесты на новую логику и на границу (API/БД), если она затронута.
- Для UI — проверка на 390 px и скриншот.
- Обновлены ADR/документация, если решение менялось.
- Нет утечки скрытых данных (проверка `HR-110` на каждом PR, затрагивающем проекции).
- Нет `TODO` без ссылки на issue.
- Отчёт содержит изменённые файлы, тесты, допущения, риски.

## 6. Команды

```powershell
pnpm install --frozen-lockfile
pnpm run build
pnpm run test
pnpm run lint
pnpm run format:check
node scripts/render-backlog.mjs --check
```

Windows-бутстрап pnpm без глобальной установки — `docs/runbooks/dev-setup.md`.

## 7. Запреты

- Писать в БД в обход сервиса и транзакций.
- Логировать тела запросов, токены, `seed`, координаты вне `explored ∪ visible`.
- Импортировать серверные модули домена в клиентские пакеты.
- Добавлять зависимости в `game-domain` (кроме `node:crypto` в server-подпути).
- Менять `worldgenVersion` без пересчёта golden-векторов.
- Деплоить в production или выполнять деструктивные операции без явного подтверждения.

## 8. Профили и навыки

- `.codex/agents/*.md` — 8 ролей: game-director, game-designer, gameplay-engineer, backend-multiplayer, ui-ux, art-pipeline, qa-security, devops-release.
- `.agents/skills/*/SKILL.md` — 8 процедур: hex-domain-design, turn-based-combat, content-pack-authoring, responsive-game-ui, multiplayer-authority, playwright-game-qa, phaser-rendering-pipeline, release-readiness.

Это документация для людей и агентов, а не runtime-зависимость игры. При конфликте приоритет: ADR → AGENTS.md → профиль → навык.
