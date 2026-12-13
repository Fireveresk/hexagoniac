import { z } from 'zod';

import { EventKindSchema } from './event-kind.js';
import { HexCoordSchema } from './hex.js';
import { UUID_PATTERN } from './protocol.js';

export const CellStateSchema = z.enum(['explored', 'visible']);
export type CellState = z.infer<typeof CellStateSchema>;

/** Клетка проекции. Скрытые клетки в снапшот не попадают вовсе. */
export const MapCellSchema = z
  .object({
    coord: HexCoordSchema,
    terrain: z.string().min(1),
    state: CellStateSchema,
    eventId: z.string().min(1).optional(),
    eventKind: EventKindSchema.optional(),
  })
  .strict();

export type MapCell = z.infer<typeof MapCellSchema>;

export const WorldExtentSchema = z
  .object({
    radius: z.number().int().positive(),
  })
  .strict();

export type WorldExtent = z.infer<typeof WorldExtentSchema>;

export const CharacterSummarySchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1).max(64),
    level: z.number().int().nonnegative(),
    hp: z.number().int().nonnegative(),
    maxHp: z.number().int().positive(),
    gold: z.number().int().nonnegative(),
    xp: z.number().int().nonnegative().optional(),
    attributes: z
      .object({
        attack: z.number().int().nonnegative(),
        defense: z.number().int().nonnegative(),
        speed: z.number().int().nonnegative(),
      })
      .strict()
      .optional(),
    equipment: z.array(z.string().min(1)).max(20).optional(),
    equipmentSets: z.array(z.string().min(1)).max(20).optional(),
  })
  .strict();

export type CharacterSummary = z.infer<typeof CharacterSummarySchema>;

export const RoamingEnemySchema = z
  .object({
    id: z.string().regex(UUID_PATTERN),
    kind: z.string().min(1).max(32),
    coord: HexCoordSchema,
  })
  .strict();

export type RoamingEnemy = z.infer<typeof RoamingEnemySchema>;

export const WorldSnapshotSchema = z
  .object({
    worldId: z.string().regex(UUID_PATTERN),
    worldgenVersion: z.string().min(1),
    revision: z.number().int().nonnegative(),
    position: HexCoordSchema,
    extent: WorldExtentSchema,
    character: CharacterSummarySchema,
    cells: z.array(MapCellSchema).max(20_000),
    legalMoves: z.array(HexCoordSchema).max(6),
    roamingEnemies: z.array(RoamingEnemySchema).max(20).optional(),
  })
  .strict();

export type WorldSnapshot = z.infer<typeof WorldSnapshotSchema>;

export const WorldSummarySchema = z
  .object({
    worldId: z.string().regex(UUID_PATTERN),
    radius: z.number().int().positive(),
    revision: z.number().int().nonnegative(),
    lastPlayedAt: z.string().min(1),
  })
  .strict();

export type WorldSummary = z.infer<typeof WorldSummarySchema>;

export const WorldListResultSchema = z
  .object({
    worlds: z.array(WorldSummarySchema).max(50),
  })
  .strict();

export type WorldListResult = z.infer<typeof WorldListResultSchema>;
