import { describe, expect, it } from 'vitest';

import {
  acceptQuestState,
  advanceQuestProgress,
  claimQuestState,
  normalizeQuestState,
  questById,
  QUESTS,
} from '../src/server/quests.js';

describe('quests', () => {
  it('advances only matching quests and clamps progress', () => {
    const state = advanceQuestProgress({}, 'defeat_enemy', 5);
    const first = state.first_blood;
    expect(first?.progress).toBe(1);
    expect(advanceQuestProgress({}, 'earn_gold', 60).gold_rush?.progress).toBe(60);
  });

  it('claims a completed quest exactly once', () => {
    const quest = questById('first_blood');
    if (!quest) throw new Error('quest missing');
    const state = advanceQuestProgress({}, 'defeat_enemy', 1);
    const claimed = claimQuestState(state, quest);
    expect(claimed.first_blood?.claimed).toBe(true);
    expect(claimQuestState(claimed, quest).first_blood?.claimed).toBe(true);
  });

  it('normalizes absent state and knows all definitions', () => {
    expect(normalizeQuestState(undefined)).toEqual({});
    expect(QUESTS.map((quest) => quest.id)).toEqual([
      'first_blood',
      'dungeon_delver',
      'gold_rush',
      'elder_hunt',
    ]);
  });

  it('does not progress an NPC quest until accepted', () => {
    const quest = questById('elder_hunt');
    if (!quest) throw new Error('quest missing');
    const before = advanceQuestProgress({}, 'defeat_enemy', 3);
    expect(before.elder_hunt).toBeUndefined();
    const accepted = acceptQuestState(before, quest);
    const after = advanceQuestProgress(accepted, 'defeat_enemy', 3);
    expect(after.elder_hunt?.progress).toBe(3);
    expect(after.elder_hunt?.accepted).toBe(true);
  });
});
