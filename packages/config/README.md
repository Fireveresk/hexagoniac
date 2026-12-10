# @hexrealms/config

Общие конфигурации TypeScript для монорепо. Пакет не собирается и не содержит кода — только пресеты.

## Использование

```json
{
  "extends": "@hexrealms/config/tsconfig.node.json"
}
```

- `tsconfig.base.json` — корневой строгий ESM-пресет (`tsconfig.base.json` в корне репозитория).
- `tsconfig.node.json` — серверные пакеты и приложения: `NodeNext`, типы `node`, эмит в `dist`.
- `tsconfig.web.json` — браузерные пакеты: DOM, `react-jsx`, `Bundler`, без эмита.

Пакеты-потребители добавляют `"@hexrealms/config": "workspace:*"` в `devDependencies`.
