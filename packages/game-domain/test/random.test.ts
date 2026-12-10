import { describe, expect, it } from 'vitest';

import { createStream, deriveRngState } from '../src/random/streams.js';
import { createRng } from '../src/random/xoshiro.js';

describe('xoshiro128**', () => {
  it('matches the golden sequence for a fixed seed', () => {
    const rng = createStream('seed-1', '1', 'worldgen');
    expect([
      rng.nextUint32(),
      rng.nextUint32(),
      rng.nextUint32(),
      rng.nextUint32(),
      rng.nextUint32(),
    ]).toEqual([4_013_121_608, 3_615_615_842, 3_157_420_689, 1_091_214_194, 3_473_659_503]);
  });

  it('is reproducible for the same stream', () => {
    const a = createStream('world-42', '1', 'events', 'dungeon-1');
    const b = createStream('world-42', '1', 'events', 'dungeon-1');
    const first = Array.from({ length: 20 }, () => a.nextUint32());
    const second = Array.from({ length: 20 }, () => b.nextUint32());
    expect(first).toEqual(second);
  });

  it('keeps purposes independent', () => {
    const worldgen = createStream('seed-1', '1', 'worldgen');
    const combat = createStream('seed-1', '1', 'combat');
    expect(worldgen.nextUint32()).toBe(4_013_121_608);
    expect(combat.nextUint32()).toBe(989_377_366);
  });

  it('separates streams by id', () => {
    const a = deriveRngState('seed-1', '1', 'events', 'a');
    const b = deriveRngState('seed-1', '1', 'events', 'b');
    expect(a).not.toEqual(b);
  });

  it('stays inside integer bounds', () => {
    const rng = createRng([1, 2, 3, 4]);
    for (let i = 0; i < 500; i += 1) {
      const value = rng.nextInt(-3, 7);
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(-3);
      expect(value).toBeLessThanOrEqual(7);
    }
  });

  it('does not mutate the input array when shuffling', () => {
    const input = [1, 2, 3, 4, 5];
    const output = createRng([9, 8, 7, 6]).shuffle(input);
    expect(input).toEqual([1, 2, 3, 4, 5]);
    expect([...output].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5]);
  });

  it('rejects invalid ranges and empty picks', () => {
    const rng = createRng([5, 5, 5, 5]);
    expect(() => rng.nextInt(5, 1)).toThrow();
    expect(() => rng.pick([])).toThrow();
  });

  it('does not collapse on an all-zero state', () => {
    const rng = createRng([0, 0, 0, 0]);
    expect(rng.nextUint32()).not.toBe(0);
  });
});
