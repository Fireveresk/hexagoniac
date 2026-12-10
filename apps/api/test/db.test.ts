import { describe, expect, it } from 'vitest';

import { pgPoolConfig } from '../src/db.js';

describe('pg pool config', () => {
  it('enables SSL for Supabase hosts', () => {
    expect(
      pgPoolConfig('postgresql://u:p@db.gzahsamtooqhwjrsioqw.supabase.co:5432/postgres'),
    ).toMatchObject({
      ssl: { rejectUnauthorized: false },
    });
    expect(
      pgPoolConfig('postgresql://u:p@aws-0-eu.pooler.supabase.com:5432/postgres?sslmode=require'),
    ).toMatchObject({ ssl: { rejectUnauthorized: false } });
  });

  it('does not force SSL for local Postgres or sslmode=disable', () => {
    expect(pgPoolConfig('postgresql://u:p@127.0.0.1:5432/postgres').ssl).toBeUndefined();
    expect(
      pgPoolConfig('postgresql://u:p@db.supabase.co:5432/postgres?sslmode=disable').ssl,
    ).toBeUndefined();
  });
});
