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
    maxHp: 12,
    attack: 2,
    defense: 0,
    speed: 3,
    xpReward: 12,
    goldReward: 7,
  },
  {
    key: 'goblin',
    name: 'Гоблин',
    maxHp: 18,
    attack: 3,
    defense: 1,
    speed: 4,
    xpReward: 20,
    goldReward: 12,
  },
  {
    key: 'ogre',
    name: 'Огр',
    maxHp: 24,
    attack: 2,
    defense: 1,
    speed: 2,
    xpReward: 40,
    goldReward: 25,
  },
];

export interface EncounterOptions {
  /** Босс подземелья: сильнейший шаблон с усилением. */
  readonly boss?: boolean;
  /** Уровень сложности; 1 — стартовый. */
  readonly tier?: number;
}

/**
 * Детерминированный состав врагов для события боя.
 * 1–2 врага из бестиария; идентификаторы стабильны.
 */
export function createEncounter(
  seed: string,
  worldgenVersion: string,
  eventKey: string,
  options: EncounterOptions = {},
): CombatantInput[] {
  const rng = createStream(seed, worldgenVersion, 'combat', `encounter:${eventKey}`);
  // MVP: один враг на событие. Группы и баланс — HR-309.
  const count = 1;
  const pool = rng.shuffle(BESTIARY);
  const enemies: CombatantInput[] = [];
  const tier = Math.max(1, options.tier ?? 1);

  for (let index = 0; index < count; index += 1) {
    const template = options.boss
      ? [...BESTIARY].sort((a, b) => b.maxHp - a.maxHp)[0]
      : pool[index % pool.length];
    if (!template) break;
    const bossScale = options.boss ? 1.1 : 1;
    enemies.push({
      id: `${template.key}-${index + 1}`,
      name: template.name,
      side: 'enemy',
      maxHp: Math.round((template.maxHp + (tier - 1) * 8) * bossScale),
      attack: template.attack + Math.floor((tier - 1) / 2),
      defense: template.defense + Math.floor((tier - 1) / 3),
      speed: template.speed + (options.boss ? 1 : 0),
      xpReward: Math.round(template.xpReward * (options.boss ? 2 : 1) + (tier - 1) * 5),
      goldReward: Math.round(template.goldReward * (options.boss ? 2 : 1) + (tier - 1)),
    });
  }

  return enemies;
}
