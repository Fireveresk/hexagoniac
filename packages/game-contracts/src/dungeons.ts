import { z } from 'zod';

import { HexCoordSchema } from './hex.js';
import { UUID_PATTERN } from './protocol.js';
import { WorldSnapshotSchema } from './world.js';

export const EVENT_ID_PATTERN = /^event:-?\d+,-?\d+$/;

export const DungeonRoomKindSchema = z.enum(['entrance', 'normal', 'chest', 'boss']);
export type DungeonRoomKind = z.infer<typeof DungeonRoomKindSchema>;

export const DungeonRoomSchema = z
  .object({
    id: z.number().int().nonnegative(),
    kind: DungeonRoomKindSchema,
    connections: z.array(z.number().int().nonnegative()).max(8),
    monsters: z.number().int().nonnegative(),
    cleared: z.boolean(),
    chestLooted: z.boolean(),
  })
  .strict();

export type DungeonRoom = z.infer<typeof DungeonRoomSchema>;

export const DungeonSnapshotSchema = z
  .object({
    dungeonId: z.string().regex(UUID_PATTERN),
    worldId: z.string().regex(UUID_PATTERN),
    eventId: z.string().regex(EVENT_ID_PATTERN),
    entrance: HexCoordSchema,
    currentRoomId: z.number().int().nonnegative(),
    rooms: z.array(DungeonRoomSchema).min(1).max(16),
    active: z.boolean(),
    completed: z.boolean(),
  })
  .strict();

export type DungeonSnapshot = z.infer<typeof DungeonSnapshotSchema>;

export const DungeonTransitionResultSchema = z
  .object({
    snapshot: WorldSnapshotSchema,
    dungeon: DungeonSnapshotSchema,
  })
  .strict();

export type DungeonTransitionResult = z.infer<typeof DungeonTransitionResultSchema>;

export const ActiveDungeonResultSchema = z
  .object({
    dungeon: DungeonSnapshotSchema.nullable(),
  })
  .strict();

export type ActiveDungeonResult = z.infer<typeof ActiveDungeonResultSchema>;

export const DungeonEnterCommandSchema = z
  .object({
    commandId: z.string().regex(UUID_PATTERN),
    expectedRevision: z.number().int().nonnegative(),
    eventId: z.string().regex(EVENT_ID_PATTERN),
  })
  .strict();

export type DungeonEnterCommand = z.infer<typeof DungeonEnterCommandSchema>;

export const DungeonExitCommandSchema = z
  .object({
    commandId: z.string().regex(UUID_PATTERN),
    expectedRevision: z.number().int().nonnegative(),
  })
  .strict();

export type DungeonExitCommand = z.infer<typeof DungeonExitCommandSchema>;

export const DungeonMoveCommandSchema = z
  .object({
    commandId: z.string().regex(UUID_PATTERN),
    expectedRevision: z.number().int().nonnegative(),
    roomId: z.number().int().nonnegative(),
  })
  .strict();

export type DungeonMoveCommand = z.infer<typeof DungeonMoveCommandSchema>;

export const DungeonLootCommandSchema = DungeonMoveCommandSchema;
export type DungeonLootCommand = z.infer<typeof DungeonLootCommandSchema>;

export const DungeonRewardSchema = z
  .object({
    gold: z.number().int().nonnegative(),
    items: z
      .array(
        z.object({ itemKey: z.string().min(1), quantity: z.number().int().positive() }).strict(),
      )
      .max(20),
  })
  .strict();

export type DungeonReward = z.infer<typeof DungeonRewardSchema>;

export const DungeonLootResultSchema = z
  .object({
    snapshot: WorldSnapshotSchema,
    dungeon: DungeonSnapshotSchema,
    reward: DungeonRewardSchema,
  })
  .strict();

export type DungeonLootResult = z.infer<typeof DungeonLootResultSchema>;

export const DungeonCombatStartCommandSchema = z
  .object({
    commandId: z.string().regex(UUID_PATTERN),
    expectedRevision: z.number().int().nonnegative(),
    roomId: z.number().int().nonnegative(),
  })
  .strict();

export type DungeonCombatStartCommand = z.infer<typeof DungeonCombatStartCommandSchema>;
