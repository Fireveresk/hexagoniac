export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface TokenStore {
  get(): string | null;
  set(token: string): void;
  clear(): void;
}

export interface StoredSession {
  readonly accessToken: string;
  readonly refreshToken?: string;
  readonly expiresAt: number;
}

export interface SessionStore {
  get(): StoredSession | null;
  set(session: StoredSession): void;
  clear(): void;
}

const TOKEN_KEY = 'hexrealms.auth.token';
const SESSION_KEY = 'hexrealms.auth.session';
const LEGACY_TTL_MS = 60 * 60 * 1000;

/** Токен в localStorage: принятый риск MVP, смягчённый CSP и коротким TTL (ADR-0007). */
export function createTokenStore(storage: KeyValueStore): TokenStore {
  return {
    get: () => storage.getItem(TOKEN_KEY),
    set: (token: string) => storage.setItem(TOKEN_KEY, token),
    clear: () => storage.removeItem(TOKEN_KEY),
  };
}

function isStoredSession(value: unknown): value is StoredSession {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.accessToken === 'string' &&
    candidate.accessToken.length > 0 &&
    typeof candidate.expiresAt === 'number' &&
    Number.isFinite(candidate.expiresAt) &&
    (candidate.refreshToken === undefined || typeof candidate.refreshToken === 'string')
  );
}

/**
 * Сессия хранится одним JSON: access + refresh + expiresAt.
 * Старый ключ с одним токеном мигрируется при чтении.
 */
export function createSessionStore(storage: KeyValueStore): SessionStore {
  return {
    get: () => {
      const raw = storage.getItem(SESSION_KEY);
      if (raw) {
        try {
          const parsed: unknown = JSON.parse(raw);
          if (isStoredSession(parsed)) return parsed;
        } catch {
          // Битый JSON — считаем сессию отсутствующей.
        }
        storage.removeItem(SESSION_KEY);
        return null;
      }

      const legacy = storage.getItem(TOKEN_KEY);
      if (!legacy) return null;
      const migrated: StoredSession = {
        accessToken: legacy,
        expiresAt: Date.now() + LEGACY_TTL_MS,
      };
      storage.setItem(SESSION_KEY, JSON.stringify(migrated));
      storage.removeItem(TOKEN_KEY);
      return migrated;
    },
    set: (session) => storage.setItem(SESSION_KEY, JSON.stringify(session)),
    clear: () => {
      storage.removeItem(SESSION_KEY);
      storage.removeItem(TOKEN_KEY);
    },
  };
}
