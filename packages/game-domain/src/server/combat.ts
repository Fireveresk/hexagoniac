import { createStream } from '../random/streams.js';
import { createRng, type RngState } from '../random/xoshiro.js';

export type CombatStatus =
  | 'created'
  | 'round_started'
  | 'actor_turn'
  | 'action_resolved'
  | 'round_end'
  | 'victory'
  | 'defeat'
  | 'retreat';

export type CombatAction =
  | { readonly type: 'attack'; readonly targetId: string }
  | { readonly type: 'power_strike'; readonly targetId: string }
  | { readonly type: 'cleave' }
  | { readonly type: 'second_wind' }
  | { readonly type: 'defend' }
  | { readonly type: 'retreat' };

export type CombatantSide = 'player' | 'enemy';

export interface CombatStatuses {
  readonly bleed: number;
  readonly poison: number;
}

export interface CombatResistances {
  readonly bleed: number;
  readonly poison: number;
}

export interface Combatant {
  readonly id: string;
  readonly name: string;
  readonly side: CombatantSide;
  readonly hp: number;
  readonly maxHp: number;
  readonly attack: number;
  readonly defense: number;
  readonly speed: number;
  readonly guarding: boolean;
  readonly boss: boolean;
  readonly enraged: boolean;
  readonly statuses: CombatStatuses;
  readonly resistances: CombatResistances;
  readonly weaponBleed: number;
  readonly poisonOnHit: number;
  readonly xpReward: number;
  readonly goldReward: number;
}

export interface CombatLogEntry {
  readonly round: number;
  readonly actorId: string;
  readonly action: CombatAction['type'] | 'enrage' | 'bleed' | 'poison';
  readonly targetId?: string;
  readonly damage: number;
  readonly hpBefore: number;
  readonly hpAfter: number;
  readonly state: CombatStatus;
}

export interface CombatRewards {
  readonly xp: number;
  readonly gold: number;
  readonly items: ReadonlyArray<{ itemKey: string; quantity: number }>;
}

export interface CombatState {
  readonly combatId: string;
  readonly status: CombatStatus;
  readonly round: number;
  readonly turnIndex: number;
  readonly initiative: readonly string[];
  readonly combatants: readonly Combatant[];
  readonly log: readonly CombatLogEntry[];
  readonly rngState: RngState;
  readonly abilityCooldowns: Readonly<Record<string, number>>;
  readonly rewards?: CombatRewards;
}

export interface CombatantInput {
  readonly id: string;
  readonly name: string;
  readonly side: CombatantSide;
  readonly maxHp: number;
  readonly attack: number;
  readonly defense: number;
  readonly speed: number;
  readonly xpReward?: number;
  readonly goldReward?: number;
  readonly boss?: boolean;
  readonly statuses?: CombatStatuses;
  readonly resistances?: CombatResistances;
  readonly weaponBleed?: number;
  readonly poisonOnHit?: number;
}

export type CombatErrorCode = 'INVALID_STATE' | 'INVALID_ACTION' | 'UNKNOWN_TARGET';

export class CombatError extends Error {
  readonly code: CombatErrorCode;

  constructor(code: CombatErrorCode, message: string) {
    super(message);
    this.name = 'CombatError';
    this.code = code;
  }
}

const TERMINAL: ReadonlySet<CombatStatus> = new Set(['victory', 'defeat', 'retreat']);

export function isTerminal(status: CombatStatus): boolean {
  return TERMINAL.has(status);
}

function combatant(input: CombatantInput): Combatant {
  return {
    id: input.id,
    name: input.name,
    side: input.side,
    hp: input.maxHp,
    maxHp: input.maxHp,
    attack: input.attack,
    defense: input.defense,
    speed: input.speed,
    guarding: false,
    boss: input.boss ?? false,
    enraged: false,
    statuses: input.statuses ?? { bleed: 0, poison: 0 },
    resistances: input.resistances ?? { bleed: 0, poison: 0 },
    weaponBleed: input.weaponBleed ?? 0,
    poisonOnHit: input.poisonOnHit ?? 0,
    xpReward: input.xpReward ?? 0,
    goldReward: input.goldReward ?? 0,
  };
}

function damageRoll(
  attacker: Combatant,
  defender: Combatant,
  rng: ReturnType<typeof createRng>,
  power = 1,
): number {
  const raw = Math.max(
    1,
    Math.floor(attacker.attack * 2 * power) - defender.defense + rng.nextInt(0, 2),
  );
  return defender.guarding ? Math.max(1, Math.floor(raw / 2)) : raw;
}

function combatantsById(state: CombatState): Map<string, Combatant> {
  return new Map(state.combatants.map((item) => [item.id, item]));
}

function rewardsFor(combatants: readonly Combatant[]): CombatRewards {
  const enemies = combatants.filter((item) => item.side === 'enemy');
  return {
    xp: enemies.reduce((sum, item) => sum + item.xpReward, 0),
    gold: enemies.reduce((sum, item) => sum + item.goldReward, 0),
    items: [],
  };
}

function allEnemiesDead(combatants: readonly Combatant[]): boolean {
  return combatants.filter((item) => item.side === 'enemy').every((item) => item.hp <= 0);
}

function playerDead(combatants: readonly Combatant[]): boolean {
  return combatants.some((item) => item.side === 'player' && item.hp <= 0);
}

function terminalState(state: CombatState): CombatState {
  if (playerDead(state.combatants)) {
    return { ...state, status: 'defeat' };
  }
  if (allEnemiesDead(state.combatants)) {
    return { ...state, status: 'victory', rewards: rewardsFor(state.combatants) };
  }
  return state;
}

function withCombatant(state: CombatState, next: Combatant): CombatState {
  return {
    ...state,
    combatants: state.combatants.map((item) => (item.id === next.id ? next : item)),
  };
}

function applyStatus(target: Combatant, key: 'bleed' | 'poison', amount: number): Combatant {
  if (amount <= 0) return target;
  const reduced = Math.max(0, amount - (target.resistances?.[key] ?? 0));
  if (reduced <= 0) return target;
  return {
    ...target,
    statuses: {
      bleed: target.statuses?.bleed ?? 0,
      poison: target.statuses?.poison ?? 0,
      [key]: Math.max(target.statuses?.[key] ?? 0, reduced),
    },
  };
}

function tickStatuses(state: CombatState, actor: Combatant): CombatState {
  const bleed = actor.statuses?.bleed ?? 0;
  const poison = actor.statuses?.poison ?? 0;
  if (bleed <= 0 && poison <= 0) return state;

  let hp = actor.hp;
  const entries: CombatLogEntry[] = [];
  for (const [action, active] of [
    ['bleed', bleed],
    ['poison', poison],
  ] as const) {
    if (active <= 0 || hp <= 0) continue;
    const hpAfter = Math.max(0, hp - 1);
    entries.push({
      round: state.round,
      actorId: actor.id,
      action,
      damage: 1,
      hpBefore: hp,
      hpAfter,
      state: 'action_resolved',
    });
    hp = hpAfter;
  }

  let next = withCombatant(state, {
    ...actor,
    hp,
    statuses: {
      bleed: Math.max(0, bleed - 1),
      poison: Math.max(0, poison - 1),
    },
  });
  next = { ...next, log: [...next.log, ...entries] };
  return terminalState(next);
}

/**
 * Создаёт бой и прокручивает автоходы врагов, пока не наступит ход игрока
 * (или бой не закончится). Инициатива — speed * 10 + бросок 0..9.
 */
export function createCombat(input: {
  combatId: string;
  player: CombatantInput;
  enemies: readonly CombatantInput[];
}): CombatState {
  if (input.enemies.length === 0)
    throw new CombatError('INVALID_ACTION', 'Нужен хотя бы один враг');
  const all = [combatant(input.player), ...input.enemies.map(combatant)];
  const ids = new Set(all.map((item) => item.id));
  if (ids.size !== all.length)
    throw new CombatError('INVALID_ACTION', 'Идентификаторы бойцов не уникальны');

  const rng = createStream(input.combatId, '1', 'combat', 'initiative');
  const rolled = all.map((item) => ({
    id: item.id,
    score: item.speed * 10 + rng.nextInt(0, 9),
  }));
  rolled.sort((a, b) => (b.score === a.score ? (a.id < b.id ? -1 : 1) : b.score - a.score));

  const base: CombatState = {
    combatId: input.combatId,
    status: 'created',
    round: 1,
    turnIndex: 0,
    initiative: rolled.map((item) => item.id),
    combatants: all,
    log: [],
    rngState: rng.state(),
    abilityCooldowns: {},
  };

  return advance({ ...base, status: 'round_started' });
}

function enemyTurn(state: CombatState, enemy: Combatant): CombatState {
  const player = state.combatants.find((item) => item.side === 'player');
  if (!player) throw new CombatError('INVALID_STATE', 'В бою нет игрока');

  let next = state;
  let attacker = enemy;
  const enrageEntries: CombatLogEntry[] = [];
  if (enemy.boss && !enemy.enraged && enemy.hp <= Math.floor(enemy.maxHp / 4)) {
    attacker = { ...enemy, enraged: true, attack: enemy.attack + 1 };
    next = withCombatant(next, attacker);
    enrageEntries.push({
      round: next.round,
      actorId: enemy.id,
      action: 'enrage',
      damage: 0,
      hpBefore: player.hp,
      hpAfter: player.hp,
      state: 'action_resolved',
    });
  }

  const rng = createRng(next.rngState);
  const damage = damageRoll(attacker, player, rng);
  const hpAfter = Math.max(0, player.hp - damage);
  const nextPlayer: Combatant = applyStatus(
    { ...player, hp: hpAfter },
    'poison',
    attacker.poisonOnHit,
  );

  next = withCombatant(next, nextPlayer);
  next = {
    ...next,
    rngState: rng.state(),
    log: [
      ...next.log,
      ...enrageEntries,
      {
        round: next.round,
        actorId: enemy.id,
        action: 'attack',
        targetId: player.id,
        damage,
        hpBefore: player.hp,
        hpAfter,
        state: 'action_resolved',
      },
    ],
  };

  return playerDead(next.combatants) ? { ...next, status: 'defeat' } : next;
}

function advance(state: CombatState): CombatState {
  let next = terminalState(state);
  if (isTerminal(next.status)) return next;

  let index = next.status === 'action_resolved' ? next.turnIndex + 1 : next.turnIndex;
  if (index >= next.initiative.length) {
    next = { ...next, round: next.round + 1, turnIndex: 0, status: 'round_end' };
    index = 0;
  }
  for (let guard = 0; guard < 1000; guard += 1) {
    const actorId = next.initiative[index];
    let actor = actorId ? combatantsById(next).get(actorId) : undefined;

    if (actor && actor.hp > 0) {
      const bled = tickStatuses(next, actor);
      if (isTerminal(bled.status)) return bled;
      next = bled;
      actor = actorId ? combatantsById(next).get(actorId) : undefined;
      if (actor && actor.hp > 0) {
        if (actor.side === 'player') {
          const refreshed: Combatant = { ...actor, guarding: false };
          next = withCombatant(next, refreshed);
          return { ...next, status: 'actor_turn', turnIndex: index };
        }
        next = enemyTurn(next, actor);
        if (isTerminal(next.status)) return next;
      }
    }

    index += 1;
    if (index >= next.initiative.length) {
      next = { ...next, round: next.round + 1, turnIndex: 0, status: 'round_end' };
      index = 0;
    }
  }

  throw new CombatError('INVALID_STATE', 'Бой не смог дойти до хода игрока');
}

function tickCooldowns(
  cooldowns: Readonly<Record<string, number>> | undefined,
): Record<string, number> {
  const next: Record<string, number> = {};
  for (const [key, value] of Object.entries(cooldowns ?? {})) {
    if (value > 1) next[key] = value - 1;
  }
  return next;
}

function requirePlayerTurn(state: CombatState): Combatant {
  if (state.status !== 'actor_turn') {
    throw new CombatError('INVALID_STATE', `Сейчас не ход игрока: ${state.status}`);
  }
  const actorId = state.initiative[state.turnIndex];
  const actor = state.combatants.find((item) => item.id === actorId);
  if (!actor || actor.side !== 'player') {
    throw new CombatError('INVALID_STATE', 'Сейчас не ход игрока');
  }
  return actor;
}

export function applyCombatAction(state: CombatState, action: CombatAction): CombatState {
  if (isTerminal(state.status)) {
    throw new CombatError('INVALID_STATE', 'Бой уже завершён');
  }
  const player = requirePlayerTurn(state);
  const cooldowns = tickCooldowns(state.abilityCooldowns);

  if (action.type === 'retreat') {
    const next: CombatState = {
      ...state,
      abilityCooldowns: cooldowns,
      status: 'retreat',
      log: [
        ...state.log,
        {
          round: state.round,
          actorId: player.id,
          action: 'retreat',
          damage: 0,
          hpBefore: player.hp,
          hpAfter: player.hp,
          state: 'retreat',
        },
      ],
    };
    return next;
  }

  if (action.type === 'second_wind') {
    if ((state.abilityCooldowns?.second_wind ?? 0) > 0) {
      throw new CombatError('INVALID_ACTION', 'Второе дыхание ещё не восстановилось');
    }
    if (player.hp >= player.maxHp) {
      throw new CombatError('INVALID_ACTION', 'Здоровье уже полное');
    }
    const hpAfter = Math.min(player.maxHp, player.hp + 4);
    let next: CombatState = {
      ...withCombatant(state, {
        ...player,
        hp: hpAfter,
        statuses: { ...player.statuses, bleed: 0, poison: 0 },
      }),
      abilityCooldowns: { ...cooldowns, second_wind: 4 },
      status: 'action_resolved',
      log: [
        ...state.log,
        {
          round: state.round,
          actorId: player.id,
          action: 'second_wind',
          damage: 0,
          hpBefore: player.hp,
          hpAfter,
          state: 'action_resolved',
        },
      ],
    };
    next = terminalState(next);
    if (isTerminal(next.status)) return next;
    return advance(next);
  }

  if (action.type === 'cleave') {
    if ((state.abilityCooldowns?.cleave ?? 0) > 0) {
      throw new CombatError('INVALID_ACTION', 'Рассечение ещё не восстановилось');
    }
    const targets = state.combatants.filter((item) => item.side === 'enemy' && item.hp > 0);
    if (targets.length === 0) {
      throw new CombatError('UNKNOWN_TARGET', 'Нет живых врагов');
    }
    const rng = createRng(state.rngState);
    let next: CombatState = { ...state, abilityCooldowns: { ...cooldowns, cleave: 3 } };
    const entries: CombatLogEntry[] = [];
    for (const target of targets) {
      const damage = damageRoll(player, target, rng, 0.6);
      const hpAfter = Math.max(0, target.hp - damage);
      const hit = applyStatus({ ...target, hp: hpAfter }, 'bleed', player.weaponBleed);
      next = withCombatant(next, hit);
      entries.push({
        round: next.round,
        actorId: player.id,
        action: 'cleave',
        targetId: target.id,
        damage,
        hpBefore: target.hp,
        hpAfter,
        state: 'action_resolved',
      });
    }
    next = {
      ...next,
      status: 'action_resolved',
      rngState: rng.state(),
      log: [...next.log, ...entries],
    };
    next = terminalState(next);
    if (isTerminal(next.status)) return next;
    return advance(next);
  }

  if (action.type === 'defend') {
    const guarded: Combatant = { ...player, guarding: true };
    let next = withCombatant({ ...state, abilityCooldowns: cooldowns }, guarded);
    next = {
      ...next,
      status: 'action_resolved',
      log: [
        ...next.log,
        {
          round: next.round,
          actorId: player.id,
          action: 'defend',
          damage: 0,
          hpBefore: player.hp,
          hpAfter: player.hp,
          state: 'action_resolved',
        },
      ],
    };
    return advance(next);
  }

  const target = state.combatants.find((item) => item.id === action.targetId);
  if (!target || target.side !== 'enemy') {
    throw new CombatError('UNKNOWN_TARGET', 'Цель должна быть живым врагом');
  }
  if (target.hp <= 0) {
    throw new CombatError('UNKNOWN_TARGET', 'Цель уже побеждена');
  }
  if (action.type === 'power_strike' && (state.abilityCooldowns?.power_strike ?? 0) > 0) {
    throw new CombatError('INVALID_ACTION', 'Приём ещё не восстановился');
  }

  const rng = createRng(state.rngState);
  const damage = damageRoll(player, target, rng, action.type === 'power_strike' ? 1.5 : 1);
  const hpAfter = Math.max(0, target.hp - damage);
  const hit = applyStatus({ ...target, hp: hpAfter }, 'bleed', player.weaponBleed);
  let next = withCombatant({ ...state, abilityCooldowns: cooldowns }, hit);
  next = {
    ...next,
    status: 'action_resolved',
    ...(action.type === 'power_strike'
      ? { abilityCooldowns: { ...cooldowns, power_strike: 2 } }
      : {}),
    rngState: rng.state(),
    log: [
      ...next.log,
      {
        round: next.round,
        actorId: player.id,
        action: action.type,
        targetId: target.id,
        damage,
        hpBefore: target.hp,
        hpAfter,
        state: 'action_resolved',
      },
    ],
  };

  next = terminalState(next);
  if (isTerminal(next.status)) return next;

  return advance(next);
}
