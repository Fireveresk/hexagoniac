# Content packs v1

- Дата: 2026-12-11
- Задачи: `HR-501`, `HR-502`, `HR-503`
- Пакеты: `content/themes/*`, `content/scenarios/*`

## Манифест

Тема и сценарий используют общий `PackManifestSchema`:

```json
{
  "id": "default",
  "kind": "theme",
  "schemaVersion": "1.0.0",
  "engineRange": ">=0.1.0 <1.0.0",
  "assets": [{ "path": "assets/hero.png", "sha256": "…64 hex…", "bytes": 1234 }]
}
```

Схемы strict: неизвестные поля и поля механики в теме отклоняются. Тема не
может содержать `damage`, `hp`, `xp`, `chance` и другие механические ключи.

## Ассеты

`packages/game-content/src/assets.ts` проверяет:

- только относительные пути без `..` и URL-схем;
- расширения: png, webp, jpg, json, woff2, mp3, ogg;
- исполняемые `.js/.html` отклоняются;
- размер файла ≤ 2 МБ, суммарно ≤ 20 МБ;
- `bytes` и `sha256` совпадают с файлом;
- спрайт-манифест, шрифты и локали существуют внутри пака.

Загрузчик темы вызывает проверку при старте API (`THEME_DIR`), сценарий — через
`SCENARIO_DIR`. Битый пак роняет запуск, а не деградирует молча.

## CLI

```powershell
pnpm run pack:validate                 # 4 пака + реестр
node scripts/packs.mjs hash content/themes/default            # посчитать хеши
node scripts/packs.mjs hash content/themes/default --write    # обновить манифест
pnpm run pack:bundle                   # dist-packs/default-theme + bundle.json
```

`validate`/`lint` используют ту же реализацию, что и серверный загрузчик.
`bundle` копирует пак и пишет `bundle.json` с sha256 и размерами каждого файла.

## Инвариантность

`apps/api/test/theme-invariance.test.ts` прогоняет один и тот же сценарий
(seed, события, бой) с двумя наборами токенов. Хеш доменного состояния
совпадает, хотя палитра отличается. Тест упадёт, если тема начнёт влиять на
механику.

## Переключение

- `?theme=ember` выбирает тему в браузере: CSS-переменные, палитра рендерера
  и локали берутся из `content/themes/ember` без пересборки.
- API принимает `THEME_DIR` и `SCENARIO_DIR`; вторая тема и сценарий
  проверяются тестами `ember-pack.test.ts` и `packs.test.ts`.
- `content/registry.json` содержит 4 пака с версией, sha256 манифеста и
  `engineRange`. Несовместимый движок, битый хеш или дублирующийся id роняют
  загрузку (`registry.test.ts`).

## Границы

- Реестр читается с диска; удалённого реестра и скачивания паков нет.
- Переключение темы — query-параметр/локальное хранилище, без UI-настройки.
- Второй сценарий меняет только allowlist-параметры; новых механик нет.
