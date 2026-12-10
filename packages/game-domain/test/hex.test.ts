import { describe, expect, it } from 'vitest';

import {
  DIRECTIONS,
  disk,
  diskIndexOf,
  distance,
  fromKey,
  hexCount,
  isInDisk,
  neighbor,
  neighbors,
  ring,
  toKey,
} from '../src/hex/index.js';

describe('hex geometry', () => {
  it('has six canonical directions', () => {
    expect(DIRECTIONS).toHaveLength(6);
    expect(new Set(DIRECTIONS.map((d) => `${d.q},${d.r}`)).size).toBe(6);
  });

  it('computes cube distance symmetrically', () => {
    const a = { q: 0, r: 0 };
    const b = { q: 3, r: -2 };
    expect(distance(a, b)).toBe(3);
    expect(distance(b, a)).toBe(3);
    expect(distance(a, a)).toBe(0);
  });

  it('keeps neighbors symmetric', () => {
    const origin = { q: 2, r: -1 };
    for (const [index, nb] of neighbors(origin).entries()) {
      expect(neighbor(nb, index + 3)).toEqual(origin);
    }
  });

  it('produces the documented disk sizes', () => {
    expect(hexCount(0)).toBe(1);
    expect(hexCount(1)).toBe(7);
    expect(hexCount(12)).toBe(469);
    expect(hexCount(30)).toBe(2_791);
    expect(hexCount(60)).toBe(10_981);
    expect(disk(12)).toHaveLength(469);
    expect(disk(30)).toHaveLength(2_791);
    expect(disk(60)).toHaveLength(10_981);
  });

  it('defines the canonical disk order used by the explored bitmap', () => {
    expect(disk(1)).toEqual([
      { q: -1, r: 0 },
      { q: -1, r: 1 },
      { q: 0, r: -1 },
      { q: 0, r: 0 },
      { q: 0, r: 1 },
      { q: 1, r: -1 },
      { q: 1, r: 0 },
    ]);
  });

  it('maps every cell to a unique index', () => {
    const cells = disk(12);
    const seen = new Set<number>();
    for (const cell of cells) {
      const index = diskIndexOf(cell, 12);
      expect(index).toBeGreaterThanOrEqual(0);
      expect(index).toBeLessThan(cells.length);
      expect(cells[index]).toEqual(cell);
      seen.add(index);
    }
    expect(seen.size).toBe(cells.length);
  });

  it('rejects cells outside the disk', () => {
    expect(isInDisk({ q: 12, r: 0 }, 12)).toBe(true);
    expect(isInDisk({ q: 13, r: 0 }, 12)).toBe(false);
    expect(() => diskIndexOf({ q: 13, r: 0 }, 12)).toThrow();
  });

  it('builds rings of the expected length', () => {
    expect(ring(0)).toHaveLength(1);
    expect(ring(1)).toHaveLength(6);
    expect(ring(2)).toHaveLength(12);
    expect(ring(12)).toHaveLength(72);
    for (const cell of ring(2)) {
      expect(distance(cell, { q: 0, r: 0 })).toBe(2);
    }
  });

  it('round-trips keys', () => {
    expect(toKey({ q: -4, r: 9 })).toBe('-4,9');
    expect(fromKey('-4,9')).toEqual({ q: -4, r: 9 });
    expect(() => fromKey('4;9')).toThrow();
  });
});
