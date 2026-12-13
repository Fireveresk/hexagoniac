import { describe, expect, it } from 'vitest';

import {
  applyCombatAction,
  type CombatAction,
  type CombatantInput,
  CombatError,
  type CombatState,
  createCombat,
} from '../src/server/combat.js';

function player(overrides: Partial<CombatantInput> = {}): CombatantInput {
  return {
    id: 'player',
    name: 'Stalker',
    side: 'player',
    maxHp: 20,
    attack: 4,
    defense: 1,
    speed: 5,
    ...overrides,
  };
}

function enemy(overrides: Partial<CombatantInput> = {}): CombatantInput {
  return {
    id: 'rat',
    name: 'Rat',
    side: 'enemy',
    maxHp: 6,
    attack: 2,
    defense: 0,
    speed: 3,
    xpReward: 12,
    goldReward: 7,
    ...overrides,
  };
}

function build(overrides?: {
  player?: Partial<CombatantInput>;
  enemy?: Partial<CombatantInput>;
}): CombatState {
  return createCombat({
    combatId: 'combat-fixed-1',
    player: player(overrides?.player),
    enemies: [enemy(overrides?.enemy)],
  });
}

describe('combat engine', () => {
  it('is deterministic for the same combatId and inputs', () => {
    expect(build()).toEqual(build());
  });

  it('starts on the player turn when the player is faster', () => {
    const state = build({ player: { speed: 100 } });
    expect(state.status).toBe('actor_turn');
    expect(state.initiative[state.turnIndex]).toBe('player');
    expect(state.round).toBe(1);
  });

  it('reaches victory and proposes rewards', () => {
    const state = applyCombatAction(build({ player: { attack: 100 } }), {
      type: 'attack',
      targetId: 'rat',
    });

    expect(state.status).toBe('victory');
    expect(state.rewards).toEqual({ xp: 12, gold: 7, items: [] });
    expect(state.combatants.find((item) => item.id === 'rat')?.hp).toBe(0);
    expect(state.log.at(-1)).toMatchObject({
      actorId: 'player',
      action: 'attack',
      targetId: 'rat',
      state: 'action_resolved',
    });
  });

  it('reaches defeat when enemies act first and hit hard', () => {
    const state = build({
      player: { maxHp: 2, speed: 1 },
      enemy: { attack: 100, speed: 100 },
    });
    expect(state.status).toBe('defeat');
    expect(state.rewards).toBeUndefined();
  });

  it('rejects actions after a terminal state', () => {
    const defeated = build({
      player: { maxHp: 2, speed: 1 },
      enemy: { attack: 100, speed: 100 },
    });
    expect(() => applyCombatAction(defeated, { type: 'defend' })).toThrow(CombatError);
  });

  it('makes defend reduce incoming damage and resets guard on the next turn', () => {
    const base = build({
      player: { maxHp: 100, attack: 0, defense: 0, speed: 100 },
      enemy: { maxHp: 100, attack: 5, defense: 0, speed: 1 },
    });
    expect(base.status).toBe('actor_turn');

    const defended = applyCombatAction(base, { type: 'defend' });
    const guardedHp = defended.combatants.find((item) => item.id === 'player')?.hp ?? 0;

    const attacked = applyCombatAction(base, { type: 'attack', targetId: 'rat' });
    const openHp = attacked.combatants.find((item) => item.id === 'player')?.hp ?? 0;

    expect(guardedHp).toBeGreaterThan(openHp);
    expect(defended.combatants.find((item) => item.id === 'player')?.guarding).toBe(false);
    expect(defended.status).toBe('actor_turn');
  });

  it('rejects an unknown or dead target without mutating state', () => {
    const state = build();
    const before = structuredClone(state);
    expect(() => applyCombatAction(state, { type: 'attack', targetId: 'missing' })).toThrow(
      CombatError,
    );
    expect(state).toEqual(before);
  });

  it('power strike deals more damage and goes on cooldown', () => {
    const options = { player: { attack: 4, speed: 100 }, enemy: { maxHp: 100 } };
    const normal = applyCombatAction(build(options), { type: 'attack', targetId: 'rat' });
    const powered = applyCombatAction(build(options), {
      type: 'power_strike',
      targetId: 'rat',
    });
    const normalDamage = normal.log.find((entry) => entry.actorId === 'player')?.damage ?? 0;
    const poweredDamage = powered.log.find((entry) => entry.actorId === 'player')?.damage ?? 0;
    expect(poweredDamage).toBeGreaterThan(normalDamage);
    expect(powered.abilityCooldowns.power_strike).toBe(2);
    expect(() => applyCombatAction(powered, { type: 'power_strike', targetId: 'rat' })).toThrow(
      CombatError,
    );
  });

  it('boss enrages below quarter HP and gains attack', () => {
    const state = applyCombatAction(
      build({ player: { attack: 8, speed: 100 }, enemy: { boss: true, maxHp: 20 } }),
      { type: 'attack', targetId: 'rat' },
    );
    const boss = state.combatants.find((item) => item.id === 'rat');
    expect(boss?.enraged).toBe(true);
    expect(boss?.attack).toBe(3);
    expect(state.log.some((entry) => entry.action === 'enrage')).toBe(true);
  });

  it('cleave hits every living enemy and goes on cooldown', () => {
    const state = createCombat({
      combatId: 'combat-cleave',
      player: player({ speed: 100, attack: 4 }),
      enemies: [enemy(), enemy({ id: 'rat-2' })],
    });
    const next = applyCombatAction(state, { type: 'cleave' });
    const hits = next.log.filter((entry) => entry.action === 'cleave');
    expect(hits).toHaveLength(2);
    expect(
      next.combatants.filter((item) => item.side === 'enemy').every((item) => item.hp < 6),
    ).toBe(true);
    expect(next.abilityCooldowns.cleave).toBe(3);
  });

  it('second wind heals and goes on cooldown', () => {
    const state = build({
      player: { speed: 1 },
      enemy: { speed: 100, attack: 5 },
    });
    const before = state.combatants.find((item) => item.side === 'player')?.hp ?? 0;
    expect(before).toBeLessThan(20);
    const next = applyCombatAction(state, { type: 'second_wind' });
    const healing = next.log.find((entry) => entry.action === 'second_wind');
    expect(healing?.hpAfter ?? 0).toBeGreaterThan(before);
    expect(next.abilityCooldowns.second_wind).toBe(4);
  });

  it('applies weapon bleed and ticks it at the enemy turn', () => {
    const state = applyCombatAction(
      build({
        player: { speed: 100, weaponBleed: 2 },
        enemy: { maxHp: 20 },
      }),
      { type: 'attack', targetId: 'rat' },
    );
    const enemy = state.combatants.find((item) => item.id === 'rat');
    expect(enemy?.statuses.bleed).toBe(1);
    expect(state.log.some((entry) => entry.action === 'bleed')).toBe(true);
  });

  it('applies poison from a spider and ticks it at the player turn', () => {
    const state = build({
      player: { speed: 1 },
      enemy: { speed: 100, poisonOnHit: 2 },
    });
    const player = state.combatants.find((item) => item.side === 'player');
    expect(player?.statuses.poison).toBe(1);
    expect(state.log.some((entry) => entry.action === 'poison')).toBe(true);
  });

  it('reduces poison duration with resistance', () => {
    const state = build({
      player: { speed: 1, resistances: { bleed: 0, poison: 1 } },
      enemy: { speed: 100, poisonOnHit: 2 },
    });
    const player = state.combatants.find((item) => item.side === 'player');
    expect(player?.statuses.poison).toBe(0);
    expect(state.log.filter((entry) => entry.action === 'poison')).toHaveLength(1);
  });

  it('retreat is terminal and grants no rewards', () => {
    const state = applyCombatAction(build(), { type: 'retreat' });
    expect(state.status).toBe('retreat');
    expect(state.rewards).toBeUndefined();
    expect(() => applyCombatAction(state, { type: 'attack', targetId: 'rat' })).toThrow(
      CombatError,
    );
  });

  it('replays a fixed action list to an identical state', () => {
    const actions: CombatAction[] = [
      { type: 'defend' },
      { type: 'attack', targetId: 'rat' },
      { type: 'attack', targetId: 'rat' },
      { type: 'attack', targetId: 'rat' },
      { type: 'attack', targetId: 'rat' },
    ];

    const run = (): CombatState => {
      let state = build({ player: { attack: 10 } });
      for (const action of actions) {
        if (state.status === 'actor_turn') state = applyCombatAction(state, action);
      }
      return state;
    };

    expect(run()).toEqual(run());
    expect(run().status).toBe('victory');
  });

  it('keeps the log integer and consistent with HP changes', () => {
    let state = build({ player: { attack: 2 }, enemy: { maxHp: 100 } });
    state = applyCombatAction(state, { type: 'attack', targetId: 'rat' });
    state = applyCombatAction(state, { type: 'defend' });

    for (const entry of state.log) {
      expect(Number.isInteger(entry.damage)).toBe(true);
      expect(entry.damage).toBeGreaterThanOrEqual(0);
      if (entry.action === 'attack') {
        expect(entry.damage).toBeGreaterThan(0);
        expect(entry.hpAfter).toBe(Math.max(0, entry.hpBefore - entry.damage));
      }
    }
    expect(state.status).toBe('actor_turn');
  });
});
