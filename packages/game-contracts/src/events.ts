import { z } from 'zod';

import { EventKindSchema } from './event-kind.js';
import { WorldSnapshotSchema } from './world.js';

export { type EventKind, EventKindSchema } from './event-kind.js';

export const RewardSchema = z
  .object({
    gold: z.number().int().nonnegative(),
    items: z
      .array(
        z
          .object({
            itemKey: z.string().min(1),
            quantity: z.number().int().positive(),
          })
          .strict(),
      )
      .max(20),
  })
  .strict();

export type Reward = z.infer<typeof RewardSchema>;

export const EventResolutionSchema = z
  .object({
    eventId: z.string().regex(/^event:-?\d+,-?\d+$/),
    kind: EventKindSchema,
    rewards: RewardSchema,
    heal: z.number().int().nonnegative().optional(),
  })
  .strict();

export type EventResolution = z.infer<typeof EventResolutionSchema>;

export const EventResolveResultSchema = z
  .object({
    snapshot: WorldSnapshotSchema,
    resolution: EventResolutionSchema,
  })
  .strict();

export type EventResolveResult = z.infer<typeof EventResolveResultSchema>;
