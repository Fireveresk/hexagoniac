import { describe, expect, it } from 'vitest';

import { loadScenarioPack, validateScenarioPack } from '../src/index.js';

const SCENARIO_DIR = 'content/scenarios/default';

describe('scenario pack', () => {
  it('loads and validates the default scenario', async () => {
    const pack = await loadScenarioPack(SCENARIO_DIR);
    expect(pack.manifest).toMatchObject({
      id: 'default',
      kind: 'scenario',
      schemaVersion: '1.0.0',
    });
    expect(pack.manifest.parameters.events.chancePerMille).toBe(90);
    expect(pack.manifest.parameters.dungeon.maxRooms).toBeGreaterThanOrEqual(
      pack.manifest.parameters.dungeon.minRooms,
    );
  });

  it('rejects unknown parameters', async () => {
    const pack = await loadScenarioPack(SCENARIO_DIR);
    expect(() =>
      validateScenarioPack({
        ...pack.manifest,
        parameters: { ...pack.manifest.parameters, script: 'alert(1)' },
      }),
    ).toThrow(/Некорректный сценарий/);
  });

  it('rejects values outside the allowlist bounds', async () => {
    const pack = await loadScenarioPack(SCENARIO_DIR);
    expect(() =>
      validateScenarioPack({
        ...pack.manifest,
        parameters: {
          ...pack.manifest.parameters,
          events: { ...pack.manifest.parameters.events, chancePerMille: 900 },
        },
      }),
    ).toThrow(/Некорректный сценарий/);

    expect(() =>
      validateScenarioPack({
        ...pack.manifest,
        parameters: {
          ...pack.manifest.parameters,
          rewards: { ...pack.manifest.parameters.rewards, chestGoldMax: 500 },
        },
      }),
    ).toThrow(/Некорректный сценарий/);
  });

  it('rejects a broken room range and zero weights', async () => {
    const pack = await loadScenarioPack(SCENARIO_DIR);
    expect(() =>
      validateScenarioPack({
        ...pack.manifest,
        parameters: {
          ...pack.manifest.parameters,
          dungeon: { minRooms: 9, maxRooms: 6, chestCount: 2 },
        },
      }),
    ).toThrow(/Некорректный сценарий/);

    expect(() =>
      validateScenarioPack({
        ...pack.manifest,
        parameters: {
          ...pack.manifest.parameters,
          events: {
            chancePerMille: 90,
            weights: { treasure: 0, chest: 0, dungeon_entrance: 0, battle: 0 },
          },
        },
      }),
    ).toThrow(/Некорректный сценарий/);
  });

  it('validates the five combat tiers', async () => {
    const pack = await loadScenarioPack(SCENARIO_DIR);
    expect(pack.manifest.parameters.combat.tiers).toHaveLength(5);
    expect(() =>
      validateScenarioPack({
        ...pack.manifest,
        parameters: {
          ...pack.manifest.parameters,
          combat: {
            tiers: [
              { enemyHp: 5, enemyAttack: 2, enemyDefense: 1, enemySpeed: 5 },
              ...pack.manifest.parameters.combat.tiers.slice(1),
            ],
          },
        },
      }),
    ).toThrow(/Некорректный сценарий/);
  });
});
