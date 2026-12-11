# Локальный запуск

- Актуально на: 2026-12-11
- Статус: MVP закрыт; `apps/api` и `apps/web` работают, production-local стек проверен.

## Требования

| Инструмент | Версия | Проверка |
|---|---|---|
| Node.js | `>=22 <25` (зафиксировано в `.nvmrc` и `engines`) | `node -v` |
| pnpm | `10.x` (зафиксировано в `packageManager`) | `pnpm -v` |
| Docker Desktop | для локального Postgres (появится в HR-006) | `docker --version` |
| Git | любая актуальная | `git --version` |

## Bootstrap pnpm без глобальной установки (Windows)

В этой среде pnpm не установлен глобально, а PowerShell блокирует `.ps1`-шимы. Рабочая схема — локальный corepack-кэш и шим в `.tools/bin` (оба каталога в `.gitignore`):

```powershell
$env:COREPACK_HOME = Join-Path $PWD '.corepack'
corepack.cmd prepare pnpm@10 --activate
New-Item -ItemType Directory -Force .tools\bin | Out-Null
corepack.cmd enable --install-directory .tools/bin pnpm
$env:PATH = (Join-Path $PWD '.tools\bin') + ';' + $env:PATH
pnpm.cmd --version
```

`COREPACK_HOME` должен быть задан в каждой новой сессии, иначе шим попытается писать в `%LOCALAPPDATA%`. Если политика выполнения позволяет, замените всё на `corepack enable` и глобальный `pnpm`.

## Основные команды

```powershell
pnpm.cmd install          # установка зависимостей (store — .pnpm-store)
pnpm.cmd run build        # tsc -b по project references
pnpm.cmd run typecheck    # то же, без вывода прогресса
pnpm.cmd run test         # vitest, пул threads
pnpm.cmd run lint         # eslint flat config
pnpm.cmd run format:check # prettier
```

В workspace девять проектов: корень, `@hexrealms/config`, `@hexrealms/game-contracts`, `@hexrealms/game-domain`, `@hexrealms/game-db`, `@hexrealms/game-content`, `@hexrealms/game-renderer`, `@hexrealms/api`, `@hexrealms/web`. `build` собирает пакеты и веб, `test` запускает 204 теста.

В ограниченной песочнице `pnpm install --frozen-lockfile` запускайте с `--ignore-scripts`: postinstall esbuild пытается spawn, который среда блокирует. Lockfile от этого не зависит, а бинарник esbuild уже установлен как optional-зависимость; в CI скрипты выполняются.

## База данных

Dev и CI используют **PGlite** — Postgres в WASM, без Docker (ADR-0013). Staging/production — локальный Postgres 16 (ADR-0014), Supabase только Auth.

```powershell
pnpm.cmd exec vitest run packages/game-db/test   # миграции, bytea, уникальные индексы
```

Если Docker доступен, можно поднять реальный Postgres:

```powershell
docker compose up -d postgres
# DATABASE_URL=postgresql://hexrealms:hexrealms@127.0.0.1:5432/hexrealms
```

Схема и миграции — `packages/game-db`, подробности в его README. Правило: миграции только добавляются в конец `MIGRATIONS`, существующие не редактируются.

## Web локально

```powershell
pnpm.cmd --filter @hexrealms/web run dev     # http://127.0.0.1:5173
pnpm.cmd --filter @hexrealms/web run build   # dist/
```

Dev-сервер проксирует `/api` на `http://127.0.0.1:3000`; адрес API задаётся `VITE_API_URL` (`apps/web/.env.example`).

Важно: Vite использует esbuild через дочерний процесс с pipe-IPC. В ограниченной песочнице `vite build`, `vite dev` и `vite preview` падают с `spawn EPERM` — это ограничение среды, а не проекта; в CI и в обычном терминале сборка проходит.

## API локально

```powershell
pnpm.cmd run build
$env:PORT='3101'; $env:AUTH_MODE='local'; $env:LOG_LEVEL='info'
node apps/api/dist/server.js
```

Проверка:

```powershell
Invoke-RestMethod http://127.0.0.1:3101/health
Invoke-RestMethod http://127.0.0.1:3101/meta
$login = Invoke-RestMethod -Method Post -Uri http://127.0.0.1:3101/auth/dev-login `
  -ContentType 'application/json' -Body '{"sub":"dev-user"}'
Invoke-RestMethod http://127.0.0.1:3101/me -Headers @{ Authorization = "Bearer $($login.token)" }
```

`AUTH_MODE=local` — встроенный IdP для dev/CI. Для Supabase задайте `AUTH_MODE=supabase` и `SUPABASE_URL`; локальный режим в production запрещён при старте. Переменные — `apps/api/.env.example`.

API использует PGlite в `.data/pglite` (создаётся при старте, в `.gitignore`). Для реального Postgres задайте `DATABASE_URL` — миграции применятся автоматически. В production `DATABASE_URL` обязателен, PGlite запрещён (ADR-0013).

## E2E

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path $PWD '.playwright-browsers'
pnpm.cmd exec playwright install chromium
pnpm.cmd run test:e2e
```

После `pnpm run build` можно прогнать баланс: `pnpm run balance` — 5 тиров по 100 детерминированных боёв, отчёт по win-rate и раундам.

Playwright сам поднимает API и Vite (`webServer`), проходит вход через локальный адаптер, создаёт мир, делает ход, проверяет сохранение после `reload`, responsive-матрицу, вход/выход из подземелья, полный сценарий награды, бой с reconnect и переключение темы — 27 тестов на desktop/tablet/mobile. В ограниченной песочнице браузер и dev-сервер требуют расширенных прав; в CI ограничения нет.

## Частые проблемы

| Симптом | Причина | Решение |
|---|---|---|
| `npm.ps1` / `pnpm.ps1` cannot be loaded | ExecutionPolicy блокирует `.ps1` | вызывайте `npm.cmd` / `pnpm.cmd` |
| `EPERM ... corepack\v1` | не задан `COREPACK_HOME` | задайте его перед вызовом шима |
| `EPERM ... rename ... node_modules` | OneDrive/Windows блокирует hardlink | уже включены `node-linker=hoisted` и `package-import-method=copy`; повторите `install` |
| `spawn EPERM` в Vitest | песочница запрещает fork с pipe-IPC | в `vitest.config.ts` включён `pool: 'threads'` |
| `Tsconfig not found` в `node_modules/...` | относительный `extends` внутри symlink-пакета | пресеты в `@hexrealms/config` самодостаточны; не добавляйте `extends: "../../..."` |
| `store-dir` вне workspace | pnpm пишет в `%LOCALAPPDATA%` | в `.npmrc` задан `store-dir=.pnpm-store` |
| `No projects matched the filters` | пустой workspace | используйте `--if-present` или добавьте пакет |

## Дальше по плану

M0 закрыт на 12/15. Остались `HR-014` (тема и локали в паке), `HR-013` (Playwright), `HR-011` (профили и навыки). Затем — веха M1: генерация мира, туман, движение, UI аутентификации, сохранение.
