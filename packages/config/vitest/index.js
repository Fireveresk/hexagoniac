/** Общие значения тестового раннера. Пакеты подключают их в своём vitest.config. */
export const testInclude = ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts'];

export const testExclude = ['**/node_modules/**', '**/dist/**', 'e2e/**', '**/coverage/**'];

export const coverageExclude = [
  '**/dist/**',
  '**/test/**',
  '**/*.d.ts',
  '**/index.ts',
  '**/*.config.*',
];
