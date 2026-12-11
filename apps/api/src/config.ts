import { z } from 'zod';

export const AUTH_MODES = ['local', 'supabase'] as const;
export type AuthMode = (typeof AUTH_MODES)[number];

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: z.string().min(1).default('127.0.0.1'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  AUTH_MODE: z.enum(AUTH_MODES).default('local'),
  SUPABASE_URL: z.string().min(1).optional(),
  SUPABASE_ANON_KEY: z.string().min(1).optional(),
  PUBLIC_APP_URL: z.string().url().optional(),
  DATABASE_URL: z.string().min(1).optional(),
  DATABASE_DIR: z.string().min(1).default('.data/pglite'),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
  SCENARIO_DIR: z.string().min(1).default('content/scenarios/default'),
  COMBAT_TTL_MINUTES: z.coerce.number().int().positive().default(60),
  BODY_LIMIT_BYTES: z.coerce.number().int().positive().default(262_144),
  THEME_DIR: z.string().min(1).default('content/themes/default'),
  PACK_REGISTRY: z.string().min(1).default('content/registry.json'),
});

export interface AppConfig {
  readonly nodeEnv: 'development' | 'test' | 'production';
  readonly port: number;
  readonly host: string;
  readonly logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
  readonly authMode: AuthMode;
  readonly supabaseUrl?: string;
  readonly supabaseAnonKey?: string;
  readonly publicAppUrl?: string;
  readonly databaseUrl?: string;
  readonly databaseDir: string;
  readonly rateLimitMax: number;
  readonly scenarioDir: string;
  readonly combatTtlMinutes: number;
  readonly bodyLimitBytes: number;
  readonly themeDir: string;
  readonly packRegistry: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Некорректная конфигурация окружения:\n${issues.join('\n')}`);
  }

  const {
    NODE_ENV,
    PORT,
    HOST,
    LOG_LEVEL,
    AUTH_MODE,
    SUPABASE_URL,
    SUPABASE_ANON_KEY,
    PUBLIC_APP_URL,
    DATABASE_URL,
    DATABASE_DIR,
    RATE_LIMIT_MAX,
    SCENARIO_DIR,
    COMBAT_TTL_MINUTES,
    BODY_LIMIT_BYTES,
    THEME_DIR,
    PACK_REGISTRY,
  } = parsed.data;

  if (AUTH_MODE === 'supabase' && !SUPABASE_URL) {
    throw new Error('SUPABASE_URL обязателен при AUTH_MODE=supabase');
  }
  if (AUTH_MODE === 'supabase' && !SUPABASE_ANON_KEY) {
    throw new Error('SUPABASE_ANON_KEY обязателен при AUTH_MODE=supabase');
  }
  if (NODE_ENV === 'production' && AUTH_MODE === 'local') {
    throw new Error('Локальный auth-адаптер запрещён в production (ADR-0007)');
  }
  if (NODE_ENV === 'production' && !DATABASE_URL) {
    throw new Error('DATABASE_URL обязателен в production: PGlite запрещён (ADR-0013)');
  }

  return {
    nodeEnv: NODE_ENV,
    port: PORT,
    host: HOST,
    logLevel: LOG_LEVEL,
    authMode: AUTH_MODE,
    ...(SUPABASE_URL ? { supabaseUrl: SUPABASE_URL } : {}),
    ...(SUPABASE_ANON_KEY ? { supabaseAnonKey: SUPABASE_ANON_KEY } : {}),
    ...(PUBLIC_APP_URL ? { publicAppUrl: PUBLIC_APP_URL } : {}),
    ...(DATABASE_URL ? { databaseUrl: DATABASE_URL } : {}),
    databaseDir: DATABASE_DIR,
    rateLimitMax: RATE_LIMIT_MAX,
    scenarioDir: SCENARIO_DIR,
    combatTtlMinutes: COMBAT_TTL_MINUTES,
    bodyLimitBytes: BODY_LIMIT_BYTES,
    themeDir: THEME_DIR,
    packRegistry: PACK_REGISTRY,
  };
}
