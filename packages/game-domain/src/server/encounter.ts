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
  readonly resistances?: { readonly bleed?: number; readonly poison?: number };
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
  {
    key: 'wolf',
    name: 'Волк',
    maxHp: 16,
    attack: 2,
    defense: 1,
    speed: 6,
    xpReward: 28,
    goldReward: 14,
  },
  {
    key: 'troll',
    name: 'Тролль',
    maxHp: 30,
    attack: 2,
    defense: 2,
    speed: 3,
    xpReward: 60,
    goldReward: 35,
    resistances: { poison: 1 },
  },
  {
    key: 'bandit',
    name: 'Разбойник',
    maxHp: 18,
    attack: 2,
    defense: 2,
    speed: 5,
    xpReward: 30,
    goldReward: 18,
  },
  {
    key: 'skeleton',
    name: 'Скелет',
    maxHp: 14,
    attack: 2,
    defense: 2,
    speed: 4,
    xpReward: 22,
    goldReward: 10,
    resistances: { bleed: 1 },
  },
  {
    key: 'spider',
    name: 'Паук',
    maxHp: 14,
    attack: 2,
    defense: 0,
    speed: 5,
    xpReward: 24,
    goldReward: 11,
  },
];

export interface EncounterOptions {
  /** Босс подземелья: сильнейший шаблон с усилением. */
  readonly boss?: boolean;
  /** Уровень сложности; 1 — стартовый. */
  readonly tier?: number;
  /** Групповой бой: два ослабленных врага вместо одного. */
  readonly group?: boolean;
  /** Конкретный шаблон (для бродячего врага). */
  readonly enemyKey?: string;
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
  // MVP: один враг на событие; групповые комнаты дают двух ослабленных врагов.
  const count = options.group ? 2 : 1;
  const tier = Math.max(1, options.tier ?? 1);
  const available =
    options.boss || tier > 1 ? BESTIARY : BESTIARY.filter((enemy) => enemy.key !== 'troll');
  const pool = rng.shuffle(available);
  const enemies: CombatantInput[] = [];

  for (let index = 0; index < count; index += 1) {
    const template = options.enemyKey
      ? BESTIARY.find((enemy) => enemy.key === options.enemyKey)
      : options.boss
        ? [...BESTIARY].sort((a, b) => b.maxHp - a.maxHp)[0]
        : pool[index % pool.length];
    if (!template) break;
    const bossScale = options.boss ? 0.8 : 1;
    const groupScale = options.group ? 0.55 : 1;
    enemies.push({
      id: `${template.key}-${index + 1}`,
      name: template.name,
      side: 'enemy',
      maxHp: Math.round((template.maxHp + (tier - 1) * 8) * bossScale * groupScale),
      attack: Math.max(
        1,
        template.attack -
          (options.boss ? 1 : 0) -
          (options.group ? 1 : 0) +
          Math.floor((tier - 1) / 2),
      ),
      defense: template.defense + Math.floor((tier - 1) / 3),
      speed: template.speed + (options.boss ? 1 : 0),
      boss: options.boss ?? false,
      poisonOnHit: template.key === 'spider' ? 2 : 0,
      resistances: {
        bleed: template.resistances?.bleed ?? 0,
        poison: template.resistances?.poison ?? 0,
      },
      xpReward: Math.round(
        (template.xpReward * (options.boss ? 2 : 1) + (tier - 1) * 5) * (options.group ? 0.6 : 1),
      ),
      goldReward: Math.round(
        (template.goldReward * (options.boss ? 2 : 1) + (tier - 1)) * (options.group ? 0.6 : 1),
      ),
    });
  }

  return enemies;
}
