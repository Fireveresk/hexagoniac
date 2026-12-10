import { describe, expect, it } from 'vitest';

import { createTokenStore, type KeyValueStore } from '../src/session/storage';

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
