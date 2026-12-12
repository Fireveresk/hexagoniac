import { describe, expect, it } from 'vitest';

import {
  activeEquipmentSets,
  EQUIPMENT,
  isEquippable,
  statsWithEquipment,
} from '../src/server/equipment.js';

describe('equipment bonuses', () => {
  it('registers all equipment pieces', () => {
    expect(Object.keys(EQUIPMENT).sort()).toEqual([
      'chainmail',
      'elven-bow',
      'iron-sword',
      'leather-armor',
      'silver-dagger',
      'steel-sword',
      'tower-shield',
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

  it('applies the frostbound set bonus when all pieces are equipped', () => {
    const base = statsWithEquipment(1, []);
    const set = statsWithEquipment(1, ['elven-bow', 'tower-shield', 'chainmail']);
    expect(set.attack).toBe(base.attack + 3);
    expect(set.defense).toBe(base.defense + 5);
    expect(set.speed).toBe(base.speed + 1);
    expect(activeEquipmentSets(['elven-bow', 'tower-shield', 'chainmail'])).toEqual(['frostbound']);
  });
});
