import { createHash } from 'node:crypto';

import { type CanonicalValue, hashCanonical } from '../hash/canonical.js';
import { type Axial, disk, distance, neighbors } from '../hex/index.js';

export const WORLDGEN_VERSION = '1';

export type TerrainKind = 'plains' | 'forest' | 'hills' | 'water' | 'mountain';

export interface TerrainInfo {
  readonly passable: boolean;
  /** Стоимость шага — резерв под pathfinding Phase 2; в MVP не расходуется. */
  readonly cost: number;
}

export const TERRAIN: Record<TerrainKind, TerrainInfo> = {
  plains: { passable: true, cost: 1 },
  forest: { passable: true, cost: 2 },
  hills: { passable: true, cost: 3 },
  water: { passable: false, cost: 0 },
  mountain: { passable: false, cost: 0 },
};

export interface WorldCell {
  readonly q: number;
  readonly r: number;
  readonly terrain: TerrainKind;
  readonly passable: boolean;
}

export interface GeneratedWorld {
  readonly worldgenVersion: string;
  readonly radius: number;
  readonly cells: readonly WorldCell[];
  readonly hash: string;
}

export interface GenerateWorldOptions {
  readonly seed: string;
  readonly radius: number;
  readonly worldgenVersion?: string;
}

const NOISE_MAX = 1024;

function mix32(value: number): number {
  let h = value >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x21f0aaad);
  h = Math.imul(h ^ (h >>> 15), 0x735a2d97);
  return (h ^ (h >>> 15)) >>> 0;
}

function lerp(a: number, b: number, t: number): number {
  return a + (((b - a) * t) >> 10);
}

/**
 * Генерация мира: единственный источник истины о террейне.
 * Детерминирована по (seed, worldgenVersion); не использует Math.random и время.
 */
export function generateWorld(options: GenerateWorldOptions): GeneratedWorld {
  const worldgenVersion = options.worldgenVersion ?? WORLDGEN_VERSION;
  const radius = options.radius;
  if (!Number.isInteger(radius) || radius < 1) {
    throw new Error(`Некорректный радиус мира: ${radius}`);
  }

  const digest = createHash('sha256')
    .update(`worldgen|${worldgenVersion}|${options.seed}`, 'utf8')
    .digest();
  const seedWords = [
    digest.readUInt32LE(0),
    digest.readUInt32LE(4),
    digest.readUInt32LE(8),
    digest.readUInt32LE(12),
  ] as const;

  function hash2(x: number, y: number, salt: number): number {
    const word = seedWords[salt % 4] ?? 0;
    let h = word ^ Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1);
    h = mix32(h);
    return h % NOISE_MAX;
  }

  function valueNoise(q: number, r: number, salt: number, scale: number): number {
    const x = Math.floor(q / scale);
    const y = Math.floor(r / scale);
    const fx = q - x * scale;
    const fy = r - y * scale;
    const tx = Math.floor((fx * NOISE_MAX) / scale);
    const ty = Math.floor((fy * NOISE_MAX) / scale);

    const v00 = hash2(x, y, salt);
    const v10 = hash2(x + 1, y, salt);
    const v01 = hash2(x, y + 1, salt);
    const v11 = hash2(x + 1, y + 1, salt);

    const top = lerp(v00, v10, tx);
    const bottom = lerp(v01, v11, tx);
    return lerp(top, bottom, ty);
  }

  function elevation(q: number, r: number): number {
    return Math.floor((valueNoise(q, r, 0, 8) * 2 + valueNoise(q, r, 1, 4)) / 3);
  }

  function moisture(q: number, r: number): number {
    return Math.floor((valueNoise(q, r, 2, 10) * 2 + valueNoise(q, r, 3, 5)) / 3);
  }

  function classify(cell: Axial): TerrainKind {
    if (cell.q === 0 && cell.r === 0) return 'plains';
    const e = elevation(cell.q, cell.r);
    const m = moisture(cell.q, cell.r);
    if (e < 300) return 'water';
    if (e > 840) return 'mountain';
    if (m > 620 && e < 760) return 'forest';
    if (e > 640) return 'hills';
    return 'plains';
  }

  const cells: WorldCell[] = disk(radius).map((coord) => {
    const terrain = classify(coord);
    return {
      q: coord.q,
      r: coord.r,
      terrain,
      passable: TERRAIN[terrain].passable,
    };
  });

  // Игрок не должен оказаться запертым на старте: гарантируем хотя бы один проход.
  const hasMove = cells.some((cell) => distance(cell, { q: 0, r: 0 }) === 1 && cell.passable);
  if (!hasMove) {
    const direction = neighbors({ q: 0, r: 0 }).find(
      (coord) => distance(coord, { q: 0, r: 0 }) === 1,
    );
    const index = cells.findIndex((cell) => cell.q === direction?.q && cell.r === direction?.r);
    const target = cells[index];
    if (target) {
      cells[index] = { ...target, terrain: 'plains', passable: true };
    }
  }

  const canonical: CanonicalValue = {
    worldgenVersion,
    radius,
    cells: cells.map((cell) => [cell.q, cell.r, cell.terrain] as CanonicalValue),
  };

  return {
    worldgenVersion,
    radius,
    cells,
    hash: hashCanonical(canonical),
  };
}

/** Клетки в радиусе обзора вокруг позиции, обрезанные границей мира. */
export function visibleCells(radius: number, position: Axial, sightRadius: number): Axial[] {
  return disk(radius).filter((cell) => distance(cell, position) <= sightRadius);
}
