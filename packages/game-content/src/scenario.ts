import { PackManifestSchema } from '@hexrealms/game-contracts';
import { z } from 'zod';

const EventWeightsSchema = z
  .object({
    treasure: z.number().int().min(0).max(20),
    chest: z.number().int().min(0).max(20),
    dungeon_entrance: z.number().int().min(0).max(20),
    battle: z.number().int().min(0).max(20),
    ambush: z.number().int().min(0).max(20),
    shrine: z.number().int().min(0).max(20),
  })
  .strict()
  .refine(
    (weights) =>
      weights.treasure +
        weights.chest +
        weights.dungeon_entrance +
        weights.battle +
        weights.ambush +
        weights.shrine >
      0,
    {
      message: 'Сумма весов событий должна быть больше нуля',
    },
  );

const DungeonSchema = z
  .object({
    minRooms: z.number().int().min(4).max(12),
    maxRooms: z.number().int().min(4).max(12),
    chestCount: z.number().int().min(0).max(4),
  })
  .strict()
  .refine((value) => value.maxRooms >= value.minRooms, {
    message: 'maxRooms должен быть не меньше minRooms',
  });

const RewardsSchema = z
  .object({
    treasureGoldMin: z.number().int().min(0).max(100),
    treasureGoldMax: z.number().int().min(0).max(200),
    chestGoldMin: z.number().int().min(0).max(100),
    chestGoldMax: z.number().int().min(0).max(200),
  })
  .strict()
  .refine(
    (value) =>
      value.treasureGoldMax >= value.treasureGoldMin && value.chestGoldMax >= value.chestGoldMin,
    { message: 'Максимум золота должен быть не меньше минимума' },
  );

const CombatTierSchema = z
  .object({
    enemyHp: z.number().int().min(10).max(100),
    enemyAttack: z.number().int().min(1).max(15),
    enemyDefense: z.number().int().min(0).max(10),
    enemySpeed: z.number().int().min(1).max(15),
  })
  .strict();

const CombatSchema = z
  .object({
    tiers: z.array(CombatTierSchema).length(5),
  })
  .strict();

/** Allowlist параметров сценария: всё, что пак может менять (ADR-0009). */
export const ScenarioParametersSchema = z
  .object({
    world: z.object({ radius: z.number().int().min(6).max(20) }).strict(),
    events: z
      .object({
        chancePerMille: z.number().int().min(0).max(300),
        weights: EventWeightsSchema,
      })
      .strict(),
    dungeon: DungeonSchema,
    rewards: RewardsSchema,
    combat: CombatSchema,
  })
  .strict();

export const ScenarioPackSchema = PackManifestSchema.extend({
  kind: z.literal('scenario'),
  parameters: ScenarioParametersSchema,
}).strict();

export type ScenarioPack = z.infer<typeof ScenarioPackSchema>;
export type ScenarioParameters = z.infer<typeof ScenarioParametersSchema>;

export const PARAMETER_LIMITS = {
  worldRadius: { min: 6, max: 20 },
  eventChancePerMille: { min: 0, max: 300 },
  eventWeight: { min: 0, max: 20 },
  dungeonRooms: { min: 4, max: 12 },
  dungeonChests: { min: 0, max: 4 },
  rewardGold: { min: 0, max: 200 },
} as const;

/**
 * Валидирует сценарий: strict-схема + границы allowlist.
 * Битый или опасный пак должен ронять старт сервера, а не «примерно работать».
 */
export function validateScenarioPack(input: unknown): ScenarioPack {
  const parsed = ScenarioPackSchema.safeParse(input);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Некорректный сценарий:\n${issues.join('\n')}`);
  }
  return parsed.data;
}
