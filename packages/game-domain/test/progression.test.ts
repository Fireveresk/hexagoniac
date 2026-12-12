import { describe, expect, it } from 'vitest';

import { createEncounter } from '../src/server/encounter.js';
import { isEquippable, statsWithEquipment } from '../src/server/equipment.js';
import { levelForXp, statsForLevel, xpForLevel } from '../src/server/progression.js';

describe('progression', () => {
  it('uses a deterministic integer XP curve', () => {
    expect(xpForLevel(1)).toBe(0);
    expect(xpForLevel(2)).toBe(50);
    expect(xpForLevel(3)).toBe(150);
    expect(xpForLevel(4)).toBe(300);
  });

  it('maps XP to the correct level', () => {
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(49)).toBe(1);
    expect(levelForXp(50)).toBe(2);
    expect(levelForXp(149)).toBe(2);
    expect(levelForXp(150)).toBe(3);
  });

  it('raises stats on level up', () => {
    expect(statsForLevel(1)).toEqual({ maxHp: 10, attack: 5, defense: 1, speed: 6 });
    expect(statsForLevel(2)).toEqual({ maxHp: 12, attack: 6, defense: 2, speed: 7 });
  });

  it('adds equipment bonuses and ignores unknown items', () => {
    expect(statsWithEquipment(1, ['iron-sword']).attack).toBe(6);
    expect(statsWithEquipment(1, ['leather-armor']).defense).toBe(2);
    expect(statsWithEquipment(1, ['iron-sword', 'leather-armor'])).toMatchObject({
      attack: 6,
      defense: 2,
    });
    expect(statsWithEquipment(1, ['unknown-item']).attack).toBe(5);
    expect(isEquippable('iron-sword')).toBe(true);
    expect(isEquippable('healing-herb')).toBe(false);
  });
});

describe('encounter', () => {
  it('is deterministic and starts with one enemy', () => {
    const a = createEncounter('world-seed', '1', 'event:2,3');
    const b = createEncounter('world-seed', '1', 'event:2,3');
    expect(a).toEqual(b);
    expect(a).toHaveLength(1);
    expect(a[0]?.side).toBe('enemy');
    expect(a[0]?.maxHp).toBeGreaterThan(0);
  });

  it('changes with the event', () => {
    const encounters = ['event:2,3', 'event:-4,1', 'event:0,7', 'event:5,-2'].map((eventKey) =>
      createEncounter('world-seed', '1', eventKey),
    );
    expect(new Set(encounters.map((encounter) => JSON.stringify(encounter))).size).toBeGreaterThan(
      1,
    );
  });
});
