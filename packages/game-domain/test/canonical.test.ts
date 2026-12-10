import { describe, expect, it } from 'vitest';

import { canonicalStringify, hashCanonical } from '../src/hash/canonical.js';

describe('canonical serialization', () => {
  it('sorts object keys regardless of insertion order', () => {
    expect(canonicalStringify({ b: 2, a: 1 })).toBe('{"a":1,"b":2}');
    expect(canonicalStringify({ a: 1, b: 2 })).toBe('{"a":1,"b":2}');
  });

  it('serializes nested structures deterministically', () => {
    expect(canonicalStringify({ b: 2, a: [1, 2, 3] })).toBe('{"a":[1,2,3],"b":2}');
  });

  it('rejects non-integer numbers', () => {
    expect(() => canonicalStringify({ damage: 1.5 })).toThrow();
    expect(() => canonicalStringify(Number.NaN)).toThrow();
  });

  it('produces a stable golden hash', () => {
    expect(hashCanonical({ b: 2, a: [1, 2, 3] })).toBe(
      '17df395fb77661fb2f96417b64819b03367b9a00303e18b0445ac09534f134e1',
    );
  });

  it('changes the hash when the state changes', () => {
    const base = hashCanonical({ q: 0, r: 0, explored: 7 });
    expect(hashCanonical({ q: 0, r: 0, explored: 8 })).not.toBe(base);
  });
});
