import { describe, expect, it } from 'vitest';

import { EQUIPMENT, isEquippable, statsWithEquipment } from '../src/server/equipment.js';

describe('equipment bonuses', () => {
  it('registers all four equipment pieces', () => {
    expect(Object.keys(EQUIPMENT).sort()).toEqual([
      'chainmail',
      'iron-sword',
      'leather-armor',
      'steel-sword',
    ]);
    expect(isEquippable('steel-sword')).toBe(true);
    expect(isEquippable('healing-herb')).toBe(false);
  });

  it('adds weapon and armor bonuses to level stats', () => {
    const base = statsWithEquipment(1, []);
    const armed = statsWithEquipment(1, ['steel-sword', 'chainmail']);
    expect(armed.attack).toBe(base.attack + 2);
    expect(armed.defense).toBe(base.defense + 2);
    expect(armed.maxHp).toBe(base.maxHp);
  });
});
