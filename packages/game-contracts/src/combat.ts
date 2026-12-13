import { z } from 'zod';

import { HexCoordSchema } from './hex.js';
import { UUID_PATTERN } from './protocol.js';
import { WorldSnapshotSchema } from './world.js';

export const CombatStatusSchema = z.enum([
  'created',
  'round_started',
  'actor_turn',
  'action_resolved',
  'round_end',
  'victory',
  'defeat',
  'retreat',
]);

export type CombatStatus = z.infer<typeof CombatStatusSchema>;

export const CombatSideSchema = z.enum(['player', 'enemy']);

export const CombatStatusesSchema = z
  .object({
    bleed: z.number().int().min(0).max(9).optional(),
    poison: z.number().int().min(0).max(9).optional(),
  })
  .strict();

export type CombatStatuses = z.infer<typeof CombatStatusesSchema>;

export const CombatResistancesSchema = z
  .object({
    bleed: z.number().int().min(0).max(9),
    poison: z.number().int().min(0).max(9),
  })
  .strict();

export type CombatResistances = z.infer<typeof CombatResistancesSchema>;

export const CombatantSchema = z
  .object({
    id: z.string().min(1).max(64),
    name: z.string().min(1).max(64),
    side: CombatSideSchema,
    hp: z.number().int().nonnegative(),
    maxHp: z.number().int().positive(),
    attack: z.number().int().nonnegative(),
    defense: z.number().int().nonnegative(),
    speed: z.number().int().nonnegative(),
    guarding: z.boolean(),
    boss: z.boolean().optional(),
    enraged: z.boolean().optional(),
    statuses: CombatStatusesSchema.optional(),
    resistances: CombatResistancesSchema.optional(),
    weaponBleed: z.number().int().nonnegative().optional(),
    poisonOnHit: z.number().int().nonnegative().optional(),
    xpReward: z.number().int().nonnegative(),
    goldReward: z.number().int().nonnegative(),
  })
  .strict();

export type Combatant = z.infer<typeof CombatantSchema>;

export const CombatLogEntrySchema = z
  .object({
    round: z.number().int().positive(),
    actorId: z.string().min(1),
    action: z.enum([
      'attack',
      'power_strike',
      'cleave',
      'second_wind',
      'bleed',
      'poison',
      'defend',
      'retreat',
      'enrage',
    ]),
    targetId: z.string().min(1).optional(),
    damage: z.number().int().nonnegative(),
    hpBefore: z.number().int().nonnegative(),
    hpAfter: z.number().int().nonnegative(),
    state: CombatStatusSchema,
  })
  .strict();

export const CombatRewardsSchema = z
  .object({
    xp: z.number().int().nonnegative(),
    gold: z.number().int().nonnegative(),
    items: z
      .array(
        z.object({ itemKey: z.string().min(1), quantity: z.number().int().positive() }).strict(),
      )
      .max(20),
  })
  .strict();

export type CombatRewards = z.infer<typeof CombatRewardsSchema>;

export const CombatSnapshotSchema = z
  .object({
    combatId: z.string().regex(UUID_PATTERN),
    status: CombatStatusSchema,
    round: z.number().int().positive(),
    turnIndex: z.number().int().nonnegative(),
    initiative: z.array(z.string().min(1)),
    activeCombatantId: z.string().min(1).nullable(),
    combatants: z.array(CombatantSchema).min(1).max(8),
    log: z.array(CombatLogEntrySchema).max(500),
    abilityCooldowns: z.record(z.string(), z.number().int().nonnegative()).optional(),
    rewards: CombatRewardsSchema.optional(),
    revision: z.number().int().nonnegative(),
  })
  .strict();

export type CombatSnapshot = z.infer<typeof CombatSnapshotSchema>;

export const CombatActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('attack'), targetId: z.string().min(1) }).strict(),
  z.object({ type: z.literal('power_strike'), targetId: z.string().min(1) }).strict(),
  z.object({ type: z.literal('cleave') }).strict(),
  z.object({ type: z.literal('second_wind') }).strict(),
  z.object({ type: z.literal('defend') }).strict(),
  z.object({ type: z.literal('retreat') }).strict(),
]);

export type CombatAction = z.infer<typeof CombatActionSchema>;

export const CombatCommandSchema = z
  .object({
    commandId: z.string().regex(UUID_PATTERN),
    expectedRevision: z.number().int().nonnegative(),
    action: CombatActionSchema,
  })
  .strict();

export type CombatCommand = z.infer<typeof CombatCommandSchema>;

export const CombatStartCommandSchema = z
  .object({
    commandId: z.string().regex(UUID_PATTERN),
    expectedRevision: z.number().int().nonnegative(),
    eventId: z.string().regex(/^event:-?\d+,-?\d+$/),
  })
  .strict();

export type CombatStartCommand = z.infer<typeof CombatStartCommandSchema>;

export const CombatResultSchema = z
  .object({
    combat: CombatSnapshotSchema,
    snapshot: WorldSnapshotSchema,
    reward: CombatRewardsSchema.optional(),
  })
  .strict();

export type CombatResult = z.infer<typeof CombatResultSchema>;

export const ActiveCombatResultSchema = z
  .object({
    combat: CombatSnapshotSchema.nullable(),
  })
  .strict();

export type ActiveCombatResult = z.infer<typeof ActiveCombatResultSchema>;

/** Позиция для будущего боя в подземелье (комната), сейчас не используется. */
export const CombatLocationSchema = z
  .object({ kind: z.literal('world'), coord: HexCoordSchema })
  .strict();
