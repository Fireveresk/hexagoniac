import { type Axial, disk, diskIndexOf, distance, hexCount, neighbors } from '../hex/index.js';
import type { EventKind, EventPlacement } from './events.js';
import type { GeneratedWorld, TerrainKind } from './worldgen.js';

/** Радиус обзора MVP (ADR-0005). В M2 переезжает в ruleset сценария. */
export const MVP_SIGHT_RADIUS = 2;

export type FogState = 'explored' | 'visible';

export interface ProjectedCell {
  readonly coord: Axial;
  readonly terrain: TerrainKind;
  readonly state: FogState;
  readonly eventId?: string;
  readonly eventKind?: EventKind;
}

export interface FogProjection {
  readonly extent: { readonly radius: number };
  readonly cells: readonly ProjectedCell[];
  readonly legalMoves: readonly Axial[];
}

function bitmapLength(radius: number): number {
  return Math.ceil(hexCount(radius) / 8);
}

/** Битовая карта explored: бит = индекс канонического обхода диска. */
export function createExploredBitmap(radius: number, initial: readonly Axial[] = []): Buffer {
  const bitmap = Buffer.alloc(bitmapLength(radius));
  for (const coord of initial) markExplored(bitmap, coord, radius);
  return bitmap;
}

export function markExplored(bitmap: Buffer, coord: Axial, radius: number): void {
  const index = diskIndexOf(coord, radius);
  const byte = index >> 3;
  const mask = 1 << (index & 7);
  const current = bitmap[byte] ?? 0;
  bitmap[byte] = current | mask;
}

export function isExplored(bitmap: Buffer, coord: Axial, radius: number): boolean {
  const index = diskIndexOf(coord, radius);
  const byte = index >> 3;
  const mask = 1 << (index & 7);
  return ((bitmap[byte] ?? 0) & mask) !== 0;
}

/** Отмечает всё, что игрок видит из позиции, как исследованное. */
export function exploreAround(
  bitmap: Buffer,
  position: Axial,
  worldRadius: number,
  sightRadius: number = MVP_SIGHT_RADIUS,
): void {
  for (const cell of disk(worldRadius)) {
    if (distance(cell, position) <= sightRadius) markExplored(bitmap, cell, worldRadius);
  }
}

/**
 * Проекция мира для игрока: только explored ∪ visible.
 * Неизвестные клетки не сериализуются; legalMoves содержат только координаты.
 */
export function projectFog(
  world: GeneratedWorld,
  options: {
    readonly position: Axial;
    readonly explored: Buffer;
    readonly sightRadius?: number;
    readonly events?: ReadonlyMap<string, EventPlacement>;
  },
): FogProjection {
  const sightRadius = options.sightRadius ?? MVP_SIGHT_RADIUS;
  const { position } = options;

  const cells: ProjectedCell[] = [];
  for (const cell of world.cells) {
    const visible = distance(cell, position) <= sightRadius;
    const explored = isExplored(options.explored, cell, world.radius);
    if (!visible && !explored) continue;
    const placement = options.events?.get(`${cell.q},${cell.r}`);
    cells.push({
      coord: { q: cell.q, r: cell.r },
      terrain: cell.terrain,
      state: visible ? 'visible' : 'explored',
      ...(placement ? { eventId: placement.id, eventKind: placement.kind } : {}),
    });
  }

  const byKey = new Map(world.cells.map((cell) => [`${cell.q},${cell.r}`, cell]));
  const legalMoves = neighbors(position)
    .filter((coord) => distance(coord, { q: 0, r: 0 }) <= world.radius)
    .filter((coord) => byKey.get(`${coord.q},${coord.r}`)?.passable === true);

  return {
    extent: { radius: world.radius },
    cells,
    legalMoves,
  };
}
