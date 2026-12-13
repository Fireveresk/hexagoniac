import { type Axial, distance, neighbors } from '../hex/index.js';
import { createStream } from '../random/streams.js';

export interface RoamingCell extends Axial {
  readonly passable: boolean;
}

export interface RoamingSpawn extends Axial {
  readonly kind: string;
}

const ROAMING_KINDS = ['rat', 'goblin', 'wolf'] as const;

/** Детерминированные точки спавна бродячих врагов вокруг стартовой клетки. */
export function spawnRoamingEnemies(
  seed: string,
  worldgenVersion: string,
  cells: readonly RoamingCell[],
  occupied: readonly Axial[] = [],
  count = 3,
): RoamingSpawn[] {
  const rng = createStream(seed, worldgenVersion, 'roam', 'spawn');
  const blocked = new Set(occupied.map((cell) => `${cell.q},${cell.r}`));
  const candidates = cells
    .filter((cell) => {
      const dist = distance({ q: 0, r: 0 }, cell);
      return cell.passable && dist >= 2 && dist <= 5 && !blocked.has(`${cell.q},${cell.r}`);
    })
    .slice()
    .sort((a, b) => `${a.q},${a.r}`.localeCompare(`${b.q},${b.r}`));
  const shuffled = rng.shuffle(candidates);
  return shuffled.slice(0, count).map((cell, index) => ({
    kind: ROAMING_KINDS[index % ROAMING_KINDS.length] ?? 'rat',
    q: cell.q,
    r: cell.r,
  }));
}

/** Один детерминированный шаг врага; при отсутствии хода остаётся на месте. */
export function nextRoamingStep(
  seed: string,
  worldgenVersion: string,
  enemyId: string,
  from: Axial,
  revision: number,
  cells: readonly RoamingCell[],
  occupied: readonly Axial[],
  player: Axial,
): Axial {
  const rng = createStream(seed, worldgenVersion, 'roam', `${enemyId}:${revision}`);
  const passable = new Map(cells.map((cell) => [`${cell.q},${cell.r}`, cell]));
  const blocked = new Set(occupied.map((cell) => `${cell.q},${cell.r}`));
  blocked.add(`${player.q},${player.r}`);
  blocked.add(`${from.q},${from.r}`);
  const options = rng
    .shuffle(neighbors(from))
    .filter(
      (cell) =>
        passable.get(`${cell.q},${cell.r}`)?.passable && !blocked.has(`${cell.q},${cell.r}`),
    );
  return options[0] ?? from;
}
