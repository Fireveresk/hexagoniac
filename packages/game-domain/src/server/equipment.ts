import { type LevelStats, statsForLevel } from './progression.js';

export interface EquipmentBonus {
  readonly attack?: number;
  readonly defense?: number;
  readonly speed?: number;
}

/** Экипировка из сундуков. */
export const EQUIPMENT: Readonly<Record<string, EquipmentBonus>> = {
  'iron-sword': { attack: 1 },
  'steel-sword': { attack: 2 },
  'elven-bow': { attack: 2, speed: 1 },
  'silver-dagger': { attack: 1, speed: 1 },
  'leather-armor': { defense: 1 },
  chainmail: { defense: 2 },
  'tower-shield': { defense: 2 },
};

export interface EquipmentSet {
  readonly id: string;
  readonly items: readonly string[];
  readonly bonus: EquipmentBonus;
}

/** Комплекты: бонус выдаётся, когда надеты все предметы. */
export const EQUIPMENT_SETS: readonly EquipmentSet[] = [
  {
    id: 'frostbound',
    items: ['elven-bow', 'tower-shield', 'chainmail'],
    bonus: { attack: 1, defense: 1 },
  },
];

export function activeEquipmentSets(equipment: readonly string[]): string[] {
  return EQUIPMENT_SETS.filter((set) => set.items.every((item) => equipment.includes(item))).map(
    (set) => set.id,
  );
}

export function isEquippable(itemKey: string): boolean {
  return itemKey in EQUIPMENT;
}

/** Базовые статы уровня плюс суммарные бонусы экипировки. */
export function statsWithEquipment(level: number, equipment: readonly string[]): LevelStats {
  const base = statsForLevel(level);
  let attack = base.attack;
  let defense = base.defense;
  let speed = base.speed;

  for (const itemKey of equipment) {
    const bonus = EQUIPMENT[itemKey];
    if (!bonus) continue;
    attack += bonus.attack ?? 0;
    defense += bonus.defense ?? 0;
    speed += bonus.speed ?? 0;
  }

  for (const set of EQUIPMENT_SETS) {
    if (!set.items.every((item) => equipment.includes(item))) continue;
    attack += set.bonus.attack ?? 0;
    defense += set.bonus.defense ?? 0;
    speed += set.bonus.speed ?? 0;
  }

  return { maxHp: base.maxHp, attack, defense, speed };
}
