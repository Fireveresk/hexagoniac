/** Аксиальная координата гекса. */
export interface Axial {
  readonly q: number;
  readonly r: number;
}

/**
 * Канонический порядок направлений (по часовой стрелке, начиная с востока).
 * Порядок зафиксирован: от него зависят golden-тесты и обходы.
 */
export const DIRECTIONS = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
] as const satisfies readonly Axial[];

export type Direction = (typeof DIRECTIONS)[number];

export function equals(a: Axial, b: Axial): boolean {
  return a.q === b.q && a.r === b.r;
}

export function neighbor(coord: Axial, direction: number): Axial {
  const dir = DIRECTIONS[((direction % 6) + 6) % 6];
  if (!dir) throw new Error(`Некорректное направление: ${direction}`);
  return { q: coord.q + dir.q, r: coord.r + dir.r };
}

export function neighbors(coord: Axial): Axial[] {
  return DIRECTIONS.map((dir) => ({ q: coord.q + dir.q, r: coord.r + dir.r }));
}

/** Кубическое расстояние между гексами. */
export function distance(a: Axial, b: Axial): number {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}

export function isInDisk(coord: Axial, radius: number): boolean {
  return distance(coord, { q: 0, r: 0 }) <= radius;
}

/** Количество клеток в диске: 3r(r+1)+1. */
export function hexCount(radius: number): number {
  if (!Number.isInteger(radius) || radius < 0) throw new Error(`Некорректный радиус: ${radius}`);
  return 3 * radius * (radius + 1) + 1;
}

/**
 * Канонический обход диска: q по возрастанию, затем r по возрастанию.
 * Этот порядок задаёт индексы битовой карты explored (ADR-0005).
 */
export function disk(radius: number): Axial[] {
  if (!Number.isInteger(radius) || radius < 0) throw new Error(`Некорректный радиус: ${radius}`);
  const cells: Axial[] = [];
  for (let q = -radius; q <= radius; q += 1) {
    const rMin = Math.max(-radius, -q - radius);
    const rMax = Math.min(radius, -q + radius);
    for (let r = rMin; r <= rMax; r += 1) {
      cells.push({ q, r });
    }
  }
  return cells;
}

/** Индекс клетки в каноническом обходе диска. Бросает, если клетка вне диска. */
export function diskIndexOf(coord: Axial, radius: number): number {
  if (!isInDisk(coord, radius)) {
    throw new Error(`Клетка (${coord.q},${coord.r}) вне диска радиуса ${radius}`);
  }
  let index = 0;
  for (let q = -radius; q < coord.q; q += 1) {
    const rMin = Math.max(-radius, -q - radius);
    const rMax = Math.min(radius, -q + radius);
    index += rMax - rMin + 1;
  }
  const rMin = Math.max(-radius, -coord.q - radius);
  return index + (coord.r - rMin);
}

/** Кольцо радиуса r в каноническом порядке (подмножество disk). */
export function ring(radius: number): Axial[] {
  if (radius === 0) return [{ q: 0, r: 0 }];
  return disk(radius).filter((cell) => distance(cell, { q: 0, r: 0 }) === radius);
}

export function toKey(coord: Axial): string {
  return `${coord.q},${coord.r}`;
}

export function fromKey(key: string): Axial {
  const match = /^(-?\d+),(-?\d+)$/.exec(key);
  if (!match) throw new Error(`Некорректный ключ гекса: ${key}`);
  return { q: Number(match[1]), r: Number(match[2]) };
}
