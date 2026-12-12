export type QuestMetric = 'defeat_enemy' | 'complete_dungeon' | 'earn_gold';

export interface QuestRewardItem {
  readonly itemKey: string;
  readonly quantity: number;
}

export interface QuestDefinition {
  readonly id: string;
  readonly metric: QuestMetric;
  readonly target: number;
  readonly rewardGold: number;
  readonly rewardItems: readonly QuestRewardItem[];
}

/** Первая цепочка целей: бой, подземелье, экономика. */
export const QUESTS: readonly QuestDefinition[] = [
  {
    id: 'first_blood',
    metric: 'defeat_enemy',
    target: 1,
    rewardGold: 20,
    rewardItems: [{ itemKey: 'healing-herb', quantity: 1 }],
  },
  {
    id: 'dungeon_delver',
    metric: 'complete_dungeon',
    target: 1,
    rewardGold: 50,
    rewardItems: [{ itemKey: 'steel-sword', quantity: 1 }],
  },
  {
    id: 'gold_rush',
    metric: 'earn_gold',
    target: 100,
    rewardGold: 30,
    rewardItems: [],
  },
];

export interface QuestProgress {
  readonly progress: number;
  readonly claimed: boolean;
}

export type QuestState = Record<string, QuestProgress>;

export function questById(id: string): QuestDefinition | undefined {
  return QUESTS.find((quest) => quest.id === id);
}

export function normalizeQuestState(value: unknown): QuestState {
  if (typeof value !== 'object' || value === null) return {};
  return value as QuestState;
}

/**
 * Увеличивает прогресс только у незавершённых/неполученных квестов.
 * Прогресс обрезается по target, чтобы UI не показывал 120/100.
 */
export function advanceQuestProgress(
  state: QuestState | null | undefined,
  metric: QuestMetric,
  amount = 1,
): QuestState {
  if (amount <= 0) return state ?? {};
  const next: QuestState = { ...(state ?? {}) };
  for (const quest of QUESTS) {
    if (quest.metric !== metric) continue;
    const current = next[quest.id] ?? { progress: 0, claimed: false };
    if (current.claimed || current.progress >= quest.target) continue;
    next[quest.id] = {
      progress: Math.min(quest.target, current.progress + amount),
      claimed: current.claimed,
    };
  }
  return next;
}

export function claimQuestState(
  state: QuestState | null | undefined,
  quest: QuestDefinition,
): QuestState {
  const next: QuestState = { ...(state ?? {}) };
  const current = next[quest.id] ?? { progress: 0, claimed: false };
  if (current.claimed || current.progress < quest.target) return next;
  next[quest.id] = { progress: current.progress, claimed: true };
  return next;
}
