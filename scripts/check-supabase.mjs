// Проверка Supabase-конфигурации без печати секретов.
// Использование: заполнить .env.staging, затем `pnpm run check:supabase`.
import { access, readFile } from 'node:fs/promises';

import { Client } from 'pg';

async function loadEnv() {
  const env = { ...process.env };
  try {
    await access('.env.staging');
    const body = await readFile('.env.staging', 'utf8');
    for (const line of body.split(/\r?\n/)) {
      const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
      if (match && match[1] && env[match[1]] === undefined) env[match[1]] = match[2];
    }
  } catch {
    // .env.staging отсутствует — используем process.env.
  }
  return env;
}

const env = await loadEnv();
const problems = [];
for (const key of ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'DATABASE_URL']) {
  if (!env[key]) problems.push(`не задан ${key}`);
}
if (problems.length > 0) {
  console.error(`Supabase не настроен:\n- ${problems.join('\n- ')}`);
  console.error('Скопируйте .env.staging.example в .env.staging и заполните значения.');
  process.exit(1);
}

const base = env.SUPABASE_URL.replace(/\/+$/, '');
const project = new URL(base).hostname;
console.log(`Проект: ${project}`);

let jwks;
try {
  const response = await fetch(`${base}/auth/v1/.well-known/jwks.json`);
  jwks = response.ok ? await response.json() : null;
} catch (error) {
  console.error(`JWKS недоступен: ${error.message}`);
  process.exit(1);
}

if (!jwks || !Array.isArray(jwks.keys) || jwks.keys.length === 0) {
  console.error('JWKS пуст. Включите asymmetric JWT signing keys в Supabase Auth.');
  process.exit(1);
}
const insecure = jwks.keys.filter((key) => key.alg === 'HS256');
if (insecure.length > 0) {
  console.error('Обнаружен HS256. API требует асимметричные ключи (ECC/RSA).');
  process.exit(1);
}
console.log(
  `JWKS: ${jwks.keys.length} ключей, алгоритмы: ${[...new Set(jwks.keys.map((k) => k.alg))].join(', ')}`,
);

const client = new Client({
  connectionString: env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});
try {
  await client.connect();
  const version = await client.query('select version()');
  console.log(`Postgres: ${String(version.rows[0]?.version ?? '').split(',')[0]}`);

  const migrations = await client.query(
    "select count(*)::int as count from information_schema.tables where table_schema='public' and table_name='schema_migrations'",
  );
  if ((migrations.rows[0]?.count ?? 0) === 0) {
    console.error('Таблица schema_migrations отсутствует: миграции ещё не применены.');
    process.exitCode = 1;
  } else {
    const applied = await client.query('select count(*)::int as count from schema_migrations');
    console.log(`Миграции: ${applied.rows[0]?.count ?? 0}`);
  }
} catch (error) {
  console.error(`Postgres недоступен: ${error.message}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}

if (process.exitCode === 1) process.exit(1);
console.log('Supabase готов: JWKS асимметричный, БД доступна.');
