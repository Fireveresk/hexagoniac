import { describe, expect, it } from 'vitest';

import { createEncounter } from '../src/server/encounter.js';

describe('encounter generation', () => {
  it('is deterministic for the same key', () => {
    const first = createEncounter('seed', '1', 'event:1,2', { tier: 1 });
    const second = createEncounter('seed', '1', 'event:1,2', { tier: 1 });
    expect(first).toEqual(second);
  });

  it('keeps the troll out of level-one normal encounters', () => {
    for (let index = 0; index < 40; index += 1) {
      const enemy = createEncounter('seed', '1', `event:${index},0`, { tier: 1 })[0];
      expect(enemy?.name).not.toBe('Тролль');
    }
  });

  it('uses a scaled troll as the dungeon boss', () => {
    const boss = createEncounter('seed', '1', 'dungeon:boss', { boss: true, tier: 1 })[0];
    expect(boss?.name).toBe('Тролль');
    expect(boss?.maxHp).toBe(24);
    expect(boss?.xpReward).toBe(120);
  });

  it('creates a group of two weaker enemies', () => {
    const group = createEncounter('seed', '1', 'dungeon:group', { group: true, tier: 1 });
    expect(group).toHaveLength(2);
    expect(new Set(group.map((enemy) => enemy.id)).size).toBe(2);
    expect(group.every((enemy) => enemy.maxHp < 20)).toBe(true);
    expect(group.every((enemy) => enemy.attack >= 1)).toBe(true);
  });

  it('scales enemies by tier', () => {
    const levelOne = createEncounter('seed', '1', 'dungeon:room', { tier: 1 })[0];
    const levelThree = createEncounter('seed', '1', 'dungeon:room', { tier: 3 })[0];
    expect(levelThree?.maxHp).toBeGreaterThan(levelOne?.maxHp ?? 0);
    expect(levelThree?.attack).toBeGreaterThanOrEqual(levelOne?.attack ?? 0);
  });
});
