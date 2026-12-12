import { z } from 'zod';

import { WorldSnapshotSchema } from './world.js';

export const QuestMetricSchema = z.enum(['defeat_enemy', 'complete_dungeon', 'earn_gold']);
export type QuestMetric = z.infer<typeof QuestMetricSchema>;

export const QuestStatusSchema = z.enum(['available', 'active', 'completed', 'claimed']);
export type QuestStatus = z.infer<typeof QuestStatusSchema>;

export const QuestRewardSchema = z
  .object({
    gold: z.number().int().nonnegative(),
    items: z
      .array(
        z.object({ itemKey: z.string().min(1), quantity: z.number().int().positive() }).strict(),
      )
      .max(20),
  })
  .strict();

export type QuestReward = z.infer<typeof QuestRewardSchema>;

export const QuestViewSchema = z
  .object({
    id: z.string().min(1).max(64),
    metric: QuestMetricSchema,
    progress: z.number().int().nonnegative(),
    target: z.number().int().positive(),
    status: QuestStatusSchema,
    reward: QuestRewardSchema,
  })
  .strict();

export type QuestView = z.infer<typeof QuestViewSchema>;

export const QuestListResultSchema = z
  .object({
    quests: z.array(QuestViewSchema).max(50),
  })
  .strict();

export type QuestListResult = z.infer<typeof QuestListResultSchema>;

export const QuestClaimResultSchema = z
  .object({
    snapshot: WorldSnapshotSchema,
    quest: QuestViewSchema,
    reward: QuestRewardSchema,
  })
  .strict();

export type QuestClaimResult = z.infer<typeof QuestClaimResultSchema>;

export const QuestAcceptResultSchema = z
  .object({
    snapshot: WorldSnapshotSchema,
    quest: QuestViewSchema,
  })
  .strict();

export type QuestAcceptResult = z.infer<typeof QuestAcceptResultSchema>;
