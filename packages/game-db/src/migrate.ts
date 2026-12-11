import { type Migration, MIGRATIONS } from './migrations.js';

export interface MigrationDatabase {
  query<T extends Record<string, unknown> = Record<string, unknown>>(sql: string): Promise<T[]>;
  exec(sql: string): Promise<void>;
}

const MIGRATION_ID_PATTERN = /^\d{4}_[a-z0-9_]+$/;

/** Разбивает SQL миграции на отдельные запросы: Supabase pooler ненадёжен для multi-statement DDL. */
export function splitSqlStatements(sql: string): string[] {
  return sql
    .split(';')
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0);
}

function assertOrdered(migrations: readonly Migration[]): void {
  let previous = '';
  for (const migration of migrations) {
    if (!MIGRATION_ID_PATTERN.test(migration.id)) {
      throw new Error(`Некорректный id миграции: ${migration.id}`);
    }
    if (migration.id <= previous) {
      throw new Error(`Миграции должны быть уникальны и отсортированы: ${migration.id}`);
    }
    previous = migration.id;
  }
}

/**
 * Применяет миграции по порядку в транзакциях и фиксирует их в schema_migrations.
 * Повторный вызов идемпотентен и возвращает только новые идентификаторы.
 */
export async function applyMigrations(
  db: MigrationDatabase,
  migrations: readonly Migration[] = MIGRATIONS,
): Promise<string[]> {
  assertOrdered(migrations);

  await db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  const rows = await db.query<{ id: string }>('SELECT id FROM schema_migrations');
  const applied = new Set(rows.map((row) => row.id));
  const newlyApplied: string[] = [];

  for (const migration of migrations) {
    if (applied.has(migration.id)) continue;
    await db.exec('BEGIN');
    try {
      for (const statement of splitSqlStatements(migration.sql)) {
        await db.exec(statement);
      }
      await db.exec(`INSERT INTO schema_migrations (id) VALUES ('${migration.id}')`);
      await db.exec('COMMIT');
      newlyApplied.push(migration.id);
    } catch (error) {
      await db.exec('ROLLBACK');
      throw error;
    }
  }

  return newlyApplied;
}

export interface MigrationStatus {
  readonly applied: string[];
  readonly pending: string[];
}

export async function migrationStatus(
  db: MigrationDatabase,
  migrations: readonly Migration[] = MIGRATIONS,
): Promise<MigrationStatus> {
  const rows = await db.query<{ id: string }>('SELECT id FROM schema_migrations ORDER BY id');
  const applied = rows.map((row) => row.id);
  const appliedSet = new Set(applied);
  return {
    applied,
    pending: migrations.filter((migration) => !appliedSet.has(migration.id)).map((m) => m.id),
  };
}
