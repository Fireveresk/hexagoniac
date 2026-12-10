/** Кривая прогрессии MVP: без плавающей точки, только целые. */

/** Суммарный XP, необходимый для достижения уровня. */
export function xpForLevel(level: number): number {
  if (level <= 1) return 0;
  return (50 * (level - 1) * level) / 2;
}

export function levelForXp(xp: number): number {
  let level = 1;
  while (level < 100 && xp >= xpForLevel(level + 1)) level += 1;
  return level;
}

export interface LevelStats {
  readonly maxHp: number;
  readonly attack: number;
  readonly defense: number;
  readonly speed: number;
}

export function statsForLevel(level: number): LevelStats {
  const safeLevel = Math.max(1, level);
  return {
    maxHp: 10 + (safeLevel - 1) * 2,
    attack: 4 + safeLevel,
    defense: 1 + Math.floor(safeLevel / 2),
    speed: 5 + safeLevel,
  };
}
