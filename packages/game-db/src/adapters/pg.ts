import type { Pool, PoolClient } from 'pg';

import type { MigrationDatabase } from '../migrate.js';

/**
 * Адаптер реального Postgres для миграций.
 * Принимает PoolClient, чтобы BEGIN/DDL/COMMIT шли в одном соединении:
 * pool.query может checkout-ить разные соединения, что ломает транзакцию.
 */
export function createPgMigrationDatabase(client: Pool | PoolClient): MigrationDatabase {
  return {
    async query<T extends Record<string, unknown> = Record<string, unknown>>(
      sql: string,
    ): Promise<T[]> {
      const result = await client.query(sql);
      return result.rows as T[];
    },
    async exec(sql: string): Promise<void> {
      await client.query(sql);
    },
  };
}
