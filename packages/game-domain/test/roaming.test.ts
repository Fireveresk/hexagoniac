import { describe, expect, it } from 'vitest';

import { nextRoamingStep, spawnRoamingEnemies } from '../src/server/roaming.js';

const cells = [
  { q: 0, r: 0, passable: true },
  { q: 1, r: 0, passable: true },
  { q: 2, r: 0, passable: true },
  { q: -1, r: 0, passable: true },
  { q: 3, r: 0, passable: false },
  { q: 4, r: 0, passable: true },
  { q: -2, r: 0, passable: true },
  { q: 5, r: 0, passable: true },
  { q: 0, r: 1, passable: true },
  { q: 0, r: -1, passable: true },
];

describe('roaming enemies', () => {
  it('spawns deterministic enemies away from the player and events', () => {
    const first = spawnRoamingEnemies('seed', '1', cells, [{ q: 2, r: 0 }], 3);
    const second = spawnRoamingEnemies('seed', '1', cells, [{ q: 2, r: 0 }], 3);
    expect(first).toEqual(second);
    expect(first).toHaveLength(3);
    for (const enemy of first) {
      expect(enemy.q === 0 && enemy.r === 0).toBe(false);
      expect(enemy.q === 2 && enemy.r === 0).toBe(false);
    }
  });

  it('does not step onto the player or another enemy', () => {
    const next = nextRoamingStep('seed', '1', 'enemy', { q: 1, r: 0 }, 1, cells, [{ q: 0, r: 1 }], {
      q: 1,
      r: 0,
    });
    expect(next).not.toEqual({ q: 1, r: 0 });
    expect(next).not.toEqual({ q: 0, r: 1 });
  });
});
