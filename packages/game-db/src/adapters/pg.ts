import type { Pool } from 'pg';

import type { MigrationDatabase } from '../migrate.js';

/** Адаптер реального Postgres (staging/production) для миграций. */
export function createPgMigrationDatabase(pool: Pool): MigrationDatabase {
  return {
    async query<T extends Record<string, unknown> = Record<string, unknown>>(
      sql: string,
    ): Promise<T[]> {
      const result = await pool.query(sql);
      return result.rows as T[];
    },
    async exec(sql: string): Promise<void> {
      await pool.query(sql);
    },
  };
}
