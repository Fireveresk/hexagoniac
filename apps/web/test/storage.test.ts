import { describe, expect, it } from 'vitest';

import { createSessionStore, createTokenStore, type KeyValueStore } from '../src/session/storage';

function memoryStore(): KeyValueStore & { readonly data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

describe('token store', () => {
  it('persists, reads and clears the token', () => {
    const storage = memoryStore();
    const store = createTokenStore(storage);

    expect(store.get()).toBeNull();
    store.set('token-1');
    expect(store.get()).toBe('token-1');
    expect(storage.data.get('hexrealms.auth.token')).toBe('token-1');
    store.clear();
    expect(store.get()).toBeNull();
  });
});

describe('session store', () => {
  it('round-trips access, refresh and expiry', () => {
    const storage = memoryStore();
    const store = createSessionStore(storage);
    const session = { accessToken: 'access', refreshToken: 'refresh', expiresAt: 123 };

    store.set(session);
    expect(store.get()).toEqual(session);
    store.clear();
    expect(store.get()).toBeNull();
  });

  it('migrates a legacy token and removes the old key', () => {
    const storage = memoryStore();
    storage.setItem('hexrealms.auth.token', 'legacy');
    const store = createSessionStore(storage);

    const session = store.get();
    expect(session?.accessToken).toBe('legacy');
    expect(session?.refreshToken).toBeUndefined();
    expect(session?.expiresAt).toBeGreaterThan(Date.now());
    expect(storage.data.get('hexrealms.auth.token')).toBeUndefined();
  });

  it('ignores corrupted JSON', () => {
    const storage = memoryStore();
    storage.setItem('hexrealms.auth.session', '{broken');
    expect(createSessionStore(storage).get()).toBeNull();
  });
});
