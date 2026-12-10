import { createStream } from '../random/streams.js';
import type { CombatantInput } from './combat.js';

export interface EnemyTemplate {
  readonly key: string;
  readonly name: string;
  readonly maxHp: number;
  readonly attack: number;
  readonly defense: number;
  readonly speed: number;
  readonly xpReward: number;
  readonly goldReward: number;
}

/** MVP-бестиарий. Числа — стартовый баланс, уточняются в HR-309. */
export const BESTIARY: readonly EnemyTemplate[] = [
  {
    key: 'rat',
    name: 'Крыса',
    maxHp: 6,
    attack: 2,
    defense: 0,
    speed: 3,
    xpReward: 12,
    goldReward: 7,
  },
  {
    key: 'goblin',
    name: 'Гоблин',
    maxHp: 10,
    attack: 3,
    defense: 1,
    speed: 4,
    xpReward: 20,
    goldReward: 12,
  },
  {
    key: 'ogre',
    name: 'Огр',
    maxHp: 14,
    attack: 4,
    defense: 1,
    speed: 2,
    xpReward: 40,
    goldReward: 25,
  },
];

/**
 * Детерминированный состав врагов для события боя.
 * 1–2 врага из бестиария; идентификаторы стабильны.
 */
export function createEncounter(
  seed: string,
  worldgenVersion: string,
  eventKey: string,
): CombatantInput[] {
  const rng = createStream(seed, worldgenVersion, 'combat', `encounter:${eventKey}`);
  // MVP: один враг на событие. Группы и баланс — HR-309.
  const count = 1;
  const pool = rng.shuffle(BESTIARY);
  const enemies: CombatantInput[] = [];

  for (let index = 0; index < count; index += 1) {
    const template = pool[index % pool.length];
    if (!template) break;
    enemies.push({
      id: `${template.key}-${index + 1}`,
      name: template.name,
      side: 'enemy',
      maxHp: template.maxHp,
      attack: template.attack,
      defense: template.defense,
      speed: template.speed,
      xpReward: template.xpReward,
      goldReward: template.goldReward,
    });
  }

  return enemies;
}
