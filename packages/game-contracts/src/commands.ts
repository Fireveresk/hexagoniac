import { z } from 'zod';

import { HexCoordSchema } from './hex.js';
import { UUID_PATTERN } from './protocol.js';

/** Общие поля любой команды: идемпотентность и оптимистичная блокировка. */
export const CommandBaseSchema = z
  .object({
    commandId: z.string().regex(UUID_PATTERN),
    expectedRevision: z.number().int().nonnegative(),
  })
  .strict();

export type CommandBase = z.infer<typeof CommandBaseSchema>;

export const MoveCommandSchema = CommandBaseSchema.extend({
  to: HexCoordSchema,
}).strict();

export type MoveCommand = z.infer<typeof MoveCommandSchema>;

/** Разрешение события: событие адресуется путём, тело — идемпотентная команда. */
export const EventResolveCommandSchema = z
  .object({
    commandId: z.string().regex(UUID_PATTERN),
    expectedRevision: z.number().int().nonnegative(),
  })
  .strict();

export type EventResolveCommand = z.infer<typeof EventResolveCommandSchema>;

export const EquipItemCommandSchema = z
  .object({
    commandId: z.string().regex(UUID_PATTERN),
    expectedRevision: z.number().int().nonnegative(),
    itemKey: z.string().min(1).max(64),
  })
  .strict();

export type EquipItemCommand = z.infer<typeof EquipItemCommandSchema>;

export const UseItemCommandSchema = z
  .object({
    commandId: z.string().regex(UUID_PATTERN),
    expectedRevision: z.number().int().nonnegative(),
    itemKey: z.string().min(1).max(64),
  })
  .strict();

export type UseItemCommand = z.infer<typeof UseItemCommandSchema>;

export const BuyItemCommandSchema = z
  .object({
    commandId: z.string().regex(UUID_PATTERN),
    expectedRevision: z.number().int().nonnegative(),
    itemKey: z.string().min(1).max(64),
  })
  .strict();

export type BuyItemCommand = z.infer<typeof BuyItemCommandSchema>;

export const ClaimQuestCommandSchema = z
  .object({
    commandId: z.string().regex(UUID_PATTERN),
    expectedRevision: z.number().int().nonnegative(),
  })
  .strict();

export type ClaimQuestCommand = z.infer<typeof ClaimQuestCommandSchema>;

export const AcceptQuestCommandSchema = z
  .object({
    commandId: z.string().regex(UUID_PATTERN),
    expectedRevision: z.number().int().nonnegative(),
  })
  .strict();

export type AcceptQuestCommand = z.infer<typeof AcceptQuestCommandSchema>;

export const RoamingCombatStartCommandSchema = z
  .object({
    commandId: z.string().regex(UUID_PATTERN),
    expectedRevision: z.number().int().nonnegative(),
    enemyId: z.string().regex(UUID_PATTERN),
  })
  .strict();

export type RoamingCombatStartCommand = z.infer<typeof RoamingCombatStartCommandSchema>;

/** Создание мира идемпотентно по commandId; ревизия ещё не существует. */
export const CreateWorldCommandSchema = z
  .object({
    commandId: z.string().regex(UUID_PATTERN),
  })
  .strict();

export type CreateWorldCommand = z.infer<typeof CreateWorldCommandSchema>;

/** Окно карты: сервер сам решает, какие клетки окна можно показать. */
export const MapWindowQuerySchema = z
  .object({
    center: HexCoordSchema,
    radius: z.number().int().min(1).max(8),
  })
  .strict();

export type MapWindowQuery = z.infer<typeof MapWindowQuerySchema>;
