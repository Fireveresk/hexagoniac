import type { Axial } from '../hex/index.js';
import { deriveRngState } from '../random/streams.js';
import { createRng } from '../random/xoshiro.js';
import type { GeneratedWorld } from './worldgen.js';

export type EventKind = 'treasure' | 'chest' | 'dungeon_entrance' | 'battle' | 'ambush' | 'shrine';

export interface EventPlacement {
  /** Стабильный идентификатор: event:<q>,<r>. */
  readonly id: string;
  readonly kind: EventKind;
}

interface EventWeight {
  readonly kind: EventKind;
  readonly weight: number;
}

/**
 * MVP-таблица событий (HR-201). Сумма весов = 9.
 * treasure 1, chest 3, dungeon_entrance 1, battle 4.
 */
export const EVENT_TABLE: readonly EventWeight[] = [
  { kind: 'treasure', weight: 1 },
  { kind: 'chest', weight: 3 },
  { kind: 'dungeon_entrance', weight: 1 },
  { kind: 'battle', weight: 4 },
  { kind: 'ambush', weight: 1 },
  { kind: 'shrine', weight: 1 },
];

export const EVENT_CHANCE_PER_MILLE = 90;

export interface EventRules {
  readonly chancePerMille: number;
  readonly weights: Readonly<Record<EventKind, number>>;
}

export const DEFAULT_EVENT_RULES: EventRules = {
  chancePerMille: EVENT_CHANCE_PER_MILLE,
  weights: Object.fromEntries(EVENT_TABLE.map((entry) => [entry.kind, entry.weight])) as Record<
    EventKind,
    number
  >,
};

export function eventIdFor(coord: Axial): string {
  return `event:${coord.q},${coord.r}`;
}

/**
 * Размещение события в клетке. Вычисляется только на сервере и только из
 * (seed, worldgenVersion, координата) — в БД попадает лишь факт разрешения.
 */
export function eventAt(
  seed: string,
  worldgenVersion: string,
  coord: Axial,
  passable: boolean,
  rules: EventRules = DEFAULT_EVENT_RULES,
): EventPlacement | null {
  if (!passable) return null;
  if (coord.q === 0 && coord.r === 0) return null;

  const totalWeight = Object.values(rules.weights).reduce((sum, weight) => sum + weight, 0);
  if (totalWeight <= 0) return null;

  const rng = createRng(deriveRngState(seed, worldgenVersion, 'events', `${coord.q},${coord.r}`));
  if (rng.nextInt(0, 999) >= rules.chancePerMille) return null;

  let roll = rng.nextInt(0, totalWeight - 1);
  for (const entry of EVENT_TABLE) {
    const weight = rules.weights[entry.kind];
    if (roll < weight) return { id: eventIdFor(coord), kind: entry.kind };
    roll -= weight;
  }
  return null;
}

/** Карта всех событий мира; в ответ игроку попадут только известные клетки. */
export function placeEvents(
  world: GeneratedWorld,
  seed: string,
  rules: EventRules = DEFAULT_EVENT_RULES,
): Map<string, EventPlacement> {
  const events = new Map<string, EventPlacement>();
  for (const cell of world.cells) {
    const placement = eventAt(seed, world.worldgenVersion, cell, cell.passable, rules);
    if (placement) events.set(`${cell.q},${cell.r}`, placement);
  }
  return events;
}
