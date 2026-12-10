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

const TOKEN_KEY = 'hexrealms.auth.token';

/** Токен в localStorage: принятый риск MVP, смягчённый CSP и коротким TTL (ADR-0007). */
export function createTokenStore(storage: KeyValueStore): TokenStore {
  return {
    get: () => storage.getItem(TOKEN_KEY),
    set: (token: string) => storage.setItem(TOKEN_KEY, token),
    clear: () => storage.removeItem(TOKEN_KEY),
  };
}
