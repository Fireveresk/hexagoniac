import { mkdir } from 'node:fs/promises';

import { PGlite } from '@electric-sql/pglite';
import { applyMigrations, schema } from '@hexrealms/game-db';
import { createPgMigrationDatabase } from '@hexrealms/game-db/pg';
import { createPgliteMigrationDatabase } from '@hexrealms/game-db/pglite';
import { drizzle as drizzlePg, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { Pool } from 'pg';

/**
 * Оба драйвера предоставляют одинаковый query builder Drizzle.
 * Тип берём от node-postgres, чтобы сервисы не зависели от конкретного драйвера.
 */
export type AppDatabase = NodePgDatabase<typeof schema>;

export interface DatabaseHandle {
  readonly db: AppDatabase;
  close(): Promise<void>;
}

export interface CreateDatabaseOptions {
  readonly databaseUrl?: string;
  readonly directory?: string;
  readonly memory?: boolean;
}

/** Supabase pooler требует SSL; sslmode=disable оставляет решение за URL. */
export function pgPoolConfig(databaseUrl: string): {
  connectionString: string;
  ssl?: { rejectUnauthorized: boolean };
} {
  if (/sslmode=disable/i.test(databaseUrl)) return { connectionString: databaseUrl };
  const needsSsl =
    /sslmode=require/i.test(databaseUrl) ||
    /supabase\.co/i.test(databaseUrl) ||
    /pooler\.supabase\.com/i.test(databaseUrl);
  return {
    connectionString: databaseUrl,
    ...(needsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  };
}

/**
 * PGlite — dev/CI, Postgres — staging/production (ADR-0013).
 * Миграции применяются при старте и идемпотентны.
 */
export async function createDatabase(options: CreateDatabaseOptions): Promise<DatabaseHandle> {
  if (options.databaseUrl) {
    const pool = new Pool({
      ...pgPoolConfig(options.databaseUrl),
      max: 5,
      idleTimeoutMillis: 10_000,
      keepAlive: true,
    });
    // Supabase pooler закрывает idle-клиентов; без обработчика pg.Pool роняет процесс.
    pool.on('error', (error) => {
      console.error('postgres pool error:', error.message);
    });
    pool.on('connect', (client) => {
      client.on('error', (error) => {
        console.error('postgres client error:', error.message);
      });
    });
    const client = await pool.connect();
    try {
      await applyMigrations(createPgMigrationDatabase(client));
    } finally {
      client.release();
    }
    const db = drizzlePg(pool, { schema }) as unknown as AppDatabase;
    return {
      db,
      close: async () => {
        await pool.end();
      },
    };
  }

  let client: PGlite;
  if (options.memory) {
    client = new PGlite();
  } else {
    const directory = options.directory ?? '.data/pglite';
    await mkdir(directory, { recursive: true });
    client = new PGlite(directory);
  }

  await applyMigrations(createPgliteMigrationDatabase(client));
  const db = drizzlePglite(client, { schema }) as unknown as AppDatabase;
  return {
    db,
    close: async () => {
      await client.close();
    },
  };
}
