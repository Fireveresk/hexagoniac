/**
 * Общий ESLint flat config для монорепо.
 * Требует peer-зависимостей: eslint, @eslint/js, typescript-eslint, globals.
 */
import js from '@eslint/js';
import simpleImportSort from 'eslint-plugin-simple-import-sort';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const CLIENT_PATHS = [
  'apps/web/**/*.{ts,tsx}',
  'packages/game-renderer/**/*.ts',
  'packages/game-ui/**/*.{ts,tsx}',
];

export function defineHexrealmsConfig() {
  return tseslint.config(
    {
      ignores: [
        '**/node_modules/**',
        '**/dist/**',
        '**/coverage/**',
        '.corepack/**',
        '.tools/**',
        '.pnpm-store/**',
        '.playwright-browsers/**',
        '.tmp/**',
        '.data/**',
        'playwright-report/**',
        'test-results/**',
        '**/*.d.ts',
      ],
    },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
      languageOptions: {
        ecmaVersion: 2023,
        sourceType: 'module',
        globals: { ...globals.node, ...globals.browser },
      },
      plugins: { 'simple-import-sort': simpleImportSort },
      rules: {
        'simple-import-sort/imports': 'error',
        'simple-import-sort/exports': 'error',
        'no-restricted-properties': [
          'error',
          {
            object: 'document',
            property: 'innerHTML',
            message: 'innerHTML запрещён: контентные строки могут содержать разметку (ADR-0007).',
          },
        ],
        '@typescript-eslint/no-unused-vars': [
          'error',
          { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
        ],
      },
    },
    {
      files: ['packages/game-domain/src/**/*.ts'],
      rules: {
        'no-restricted-properties': [
          'error',
          {
            object: 'Math',
            property: 'random',
            message:
              'Домен обязан использовать PRNG-потоки (ADR-0003): Math.random ломает детерминизм.',
          },
        ],
        'no-restricted-globals': [
          'error',
          {
            name: 'Date',
            message: 'В домене нет текущего времени: состояние должно быть воспроизводимым.',
          },
        ],
      },
    },
    {
      files: CLIENT_PATHS,
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              {
                group: ['@hexrealms/game-domain/server', '**/game-domain/src/server/**'],
                message: 'Серверный домен нельзя импортировать на клиенте (ADR-0005).',
              },
            ],
          },
        ],
      },
    },
  );
}
