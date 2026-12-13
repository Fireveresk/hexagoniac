import { coverageExclude, testExclude, testInclude } from '@hexrealms/config/vitest';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    pool: 'threads',
    testTimeout: 30_000,
    hookTimeout: 30_000,
    retry: 1,
    include: testInclude,
    exclude: testExclude,
    passWithNoTests: false,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      exclude: coverageExclude,
    },
  },
});
