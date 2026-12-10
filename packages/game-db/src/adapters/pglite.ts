import type { PGlite } from '@electric-sql/pglite';

import type { MigrationDatabase } from '../migrate.js';

/** Адаптер PGlite для dev/CI (ADR-0013). Только для локальных и тестовых сценариев. */
export function createPgliteMigrationDatabase(pg: PGlite): MigrationDatabase {
  return {
    async query<T extends Record<string, unknown> = Record<string, unknown>>(
      sql: string,
    ): Promise<T[]> {
      const result = await pg.query<T>(sql);
      return result.rows;
    },
    async exec(sql: string): Promise<void> {
      await pg.exec(sql);
    },
  };
}
