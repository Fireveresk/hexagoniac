import { randomUUID } from 'node:crypto';

import {
  type CombatCommand,
  type CombatResult,
  CombatResultSchema,
  type CombatSnapshot,
  CombatSnapshotSchema,
  type CombatStartCommand,
  type DungeonCombatStartCommand,
  type RoamingCombatStartCommand,
} from '@hexrealms/game-contracts';
import {
  type CharacterRow,
  characters,
  type CombatSessionRow,
  combatSessions,
  commandLog,
  dungeonInstances,
  inventoryItems,
  rewardGrants,
  roamingEnemies,
  worldEvents,
  type WorldPlayerRow,
  worldPlayers,
  type WorldRow,
  worlds,
} from '@hexrealms/game-db';
import { distance } from '@hexrealms/game-domain/hex';
import {
  activeEquipmentSets,
  applyCombatAction,
  clearDungeonRoom,
  type CombatantInput,
  CombatError,
  type CombatState,
  createCombat,
  createEncounter,
  DungeonError,
  type DungeonState,
  eventAt,
  generateWorld,
  isExplored,
  levelForXp,
  resetDungeonToEntrance,
  statsForLevel,
  statsWithEquipment,
} from '@hexrealms/game-domain/server';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';

import type { AppDatabase } from './db.js';
import { ApiError } from './errors.js';
import { advanceCharacterQuests, buildSnapshot, getEventRules } from './worlds.js';

const EVENT_ID_PATTERN = /^event:(-?\d+),(-?\d+)$/;
const ACTIVE_STATUSES = [
  'created',
  'round_started',
  'actor_turn',
  'action_resolved',
  'round_end',
] as const;

function parseEventId(eventId: string): { q: number; r: number } {
  const match = EVENT_ID_PATTERN.exec(eventId);
  if (!match) throw new ApiError('VALIDATION_FAILED', 422, 'Некорректный идентификатор события');
  return { q: Number(match[1]), r: Number(match[2]) };
}

export function toCombatSnapshot(
  combatId: string,
  state: CombatState,
  revision: number,
): CombatSnapshot {
  return CombatSnapshotSchema.parse({
    combatId,
    status: state.status,
    round: state.round,
    turnIndex: state.turnIndex,
    initiative: state.initiative,
    activeCombatantId: state.initiative[state.turnIndex] ?? null,
    combatants: state.combatants,
    log: state.log,
    abilityCooldowns: state.abilityCooldowns ?? {},
    ...(state.rewards ? { rewards: state.rewards } : {}),
    revision,
  });
}

function playerInput(character: CharacterRow): CombatantInput {
  const level = character.level || 1;
  const stats = statsForLevel(level);
  const attributes = character.attributes ?? {};
  const equipment = character.equipment ?? [];
  const sets = activeEquipmentSets(equipment);
  return {
    id: 'player',
    name: character.name,
    side: 'player',
    maxHp: character.maxHp || stats.maxHp,
    attack: attributes.attack ?? stats.attack,
    defense: attributes.defense ?? stats.defense,
    speed: attributes.speed ?? stats.speed,
    weaponBleed: equipment.includes('silver-dagger') ? 2 : 0,
    poisonOnHit: 0,
    resistances: {
      bleed: equipment.includes('chainmail') || sets.includes('frostbound') ? 1 : 0,
      poison: equipment.includes('tower-shield') || sets.includes('frostbound') ? 1 : 0,
    },
  };
}

function assertFresh(row: CombatSessionRow, ttlMinutes: number): void {
  const ageMs = Date.now() - row.updatedAt.getTime();
  if (ageMs > ttlMinutes * 60_000) {
    throw new ApiError('COMBAT_EXPIRED', 410, 'Бой истёк, начните заново');
  }
}

type RewardData = {
  xp: number;
  gold: number;
  items: ReadonlyArray<{ itemKey: string; quantity: number }>;
};

async function grantVictory(
  t: AppDatabase,
  combatId: string,
  character: CharacterRow,
  reward: RewardData,
): Promise<void> {
  const xp = character.xp + reward.xp;
  const level = levelForXp(xp);
  const stats = statsWithEquipment(level, character.equipment ?? []);

  await t
    .update(characters)
    .set({
      xp,
      level,
      gold: character.gold + reward.gold,
      maxHp: stats.maxHp,
      hp: stats.maxHp,
      attributes: {
        attack: stats.attack,
        defense: stats.defense,
        speed: stats.speed,
      },
    })
    .where(eq(characters.id, character.id));

  for (const item of reward.items) {
    await t
      .insert(inventoryItems)
      .values({ characterId: character.id, itemKey: item.itemKey, quantity: item.quantity })
      .onConflictDoUpdate({
        target: [inventoryItems.characterId, inventoryItems.itemKey],
        set: { quantity: sql`${inventoryItems.quantity} + ${item.quantity}` },
      });
  }

  await t.insert(rewardGrants).values({
    combatId,
    xp: reward.xp,
    gold: reward.gold,
    items: reward.items as Array<{ itemKey: string; quantity: number }>,
  });
}

async function loadWorldForCombat(
  t: AppDatabase,
  worldId: string,
  userId: string,
): Promise<{ world: WorldRow; player: WorldPlayerRow }> {
  const [world] = await t.select().from(worlds).where(eq(worlds.id, worldId)).limit(1);
  const [player] = await t
    .select()
    .from(worldPlayers)
    .where(and(eq(worldPlayers.worldId, worldId), eq(worldPlayers.userId, userId)))
    .limit(1);
  if (!world || !player) throw new ApiError('NOT_FOUND', 404, 'Мир не найден');
  return { world, player };
}

export async function startCombat(
  db: AppDatabase,
  user: { id: string },
  worldId: string,
  command: CombatStartCommand,
): Promise<CombatResult> {
  const coord = parseEventId(command.eventId);

  const [logged] = await db
    .select()
    .from(commandLog)
    .where(and(eq(commandLog.worldId, worldId), eq(commandLog.commandId, command.commandId)))
    .limit(1);
  if (logged) {
    const parsed = CombatResultSchema.safeParse(logged.result);
    if (!parsed.success) throw new ApiError('INTERNAL', 500, 'Повреждённый лог команды');
    return parsed.data;
  }

  return db.transaction(async (tx) => {
    const t = tx as unknown as AppDatabase;

    const [world] = await t
      .select()
      .from(worlds)
      .where(and(eq(worlds.id, worldId), eq(worlds.ownerId, user.id)))
      .for('update');
    if (!world) throw new ApiError('NOT_FOUND', 404, 'Мир не найден');
    if (world.revision !== command.expectedRevision) {
      throw new ApiError('REVISION_CONFLICT', 409, 'Мир изменился, обновите снапшот');
    }

    const [player] = await t
      .select()
      .from(worldPlayers)
      .where(and(eq(worldPlayers.worldId, worldId), eq(worldPlayers.userId, user.id)))
      .for('update');
    if (!player) throw new ApiError('NOT_FOUND', 404, 'Мир не найден');

    const [character] = await t
      .select()
      .from(characters)
      .where(and(eq(characters.worldId, worldId), eq(characters.userId, user.id)))
      .for('update');
    if (!character) throw new ApiError('INTERNAL', 500, 'Персонаж не найден');

    const generated = generateWorld({
      seed: world.seed,
      radius: world.radius,
      worldgenVersion: world.worldgenVersion,
    });
    const cell = generated.cells.find((item) => item.q === coord.q && item.r === coord.r);
    if (!cell) throw new ApiError('VALIDATION_FAILED', 422, 'Событие вне мира');

    const placement = eventAt(
      world.seed,
      world.worldgenVersion,
      coord,
      cell.passable,
      getEventRules(),
    );
    if (!placement || (placement.kind !== 'battle' && placement.kind !== 'ambush')) {
      throw new ApiError('VALIDATION_FAILED', 422, 'Это событие не является боем');
    }
    if (!isExplored(Buffer.from(player.explored), coord, world.radius)) {
      throw new ApiError('VALIDATION_FAILED', 422, 'Событие ещё не обнаружено');
    }

    const [resolved] = await t
      .select()
      .from(worldEvents)
      .where(and(eq(worldEvents.worldId, worldId), eq(worldEvents.eventKey, command.eventId)))
      .limit(1);
    if (resolved) throw new ApiError('EVENT_RESOLVED', 409, 'Это событие уже разрешено');

    const [active] = await t
      .select()
      .from(combatSessions)
      .where(
        and(
          eq(combatSessions.worldId, worldId),
          eq(combatSessions.userId, user.id),
          inArray(combatSessions.status, [...ACTIVE_STATUSES]),
        ),
      )
      .limit(1);
    if (active) throw new ApiError('COMBAT_STATE', 409, 'Сначала завершите текущий бой');

    const combatId = randomUUID();
    const state = createCombat({
      combatId,
      player: playerInput(character),
      enemies: createEncounter(world.seed, world.worldgenVersion, command.eventId, {
        group: placement.kind === 'ambush',
        tier: character.level || 1,
      }),
    });

    const [row] = await t
      .insert(combatSessions)
      .values({
        id: combatId,
        worldId,
        userId: user.id,
        status: state.status,
        state: state as unknown as Record<string, unknown>,
        revision: 0,
      })
      .returning();
    if (!row) throw new ApiError('INTERNAL', 500, 'Не удалось создать бой');
    await t.insert(worldEvents).values({
      worldId,
      eventKey: command.eventId,
      payload: { kind: placement.kind, combatId },
    });

    const revision = world.revision + 1;
    const now = new Date();
    await t.update(worlds).set({ revision, updatedAt: now }).where(eq(worlds.id, worldId));
    await t
      .update(worldPlayers)
      .set({ lastPlayedAt: now })
      .where(and(eq(worldPlayers.worldId, worldId), eq(worldPlayers.userId, user.id)));

    const snapshot = await buildSnapshot(
      t,
      { ...world, revision, updatedAt: now },
      { ...player, lastPlayedAt: now },
      user.id,
    );

    const result: CombatResult = {
      combat: toCombatSnapshot(combatId, state, 0),
      snapshot,
    };

    await t.insert(commandLog).values({
      worldId,
      userId: user.id,
      commandId: command.commandId,
      commandType: 'combat_start',
      result: result as unknown as Record<string, unknown>,
    });

    return result;
  });
}

export async function startRoamingCombat(
  db: AppDatabase,
  user: { id: string },
  worldId: string,
  command: RoamingCombatStartCommand,
): Promise<CombatResult> {
  const [logged] = await db
    .select()
    .from(commandLog)
    .where(and(eq(commandLog.worldId, worldId), eq(commandLog.commandId, command.commandId)))
    .limit(1);
  if (logged) {
    const parsed = CombatResultSchema.safeParse(logged.result);
    if (!parsed.success) throw new ApiError('INTERNAL', 500, 'Повреждённый лог команды');
    return parsed.data;
  }

  return db.transaction(async (tx) => {
    const t = tx as unknown as AppDatabase;

    const [world] = await t
      .select()
      .from(worlds)
      .where(and(eq(worlds.id, worldId), eq(worlds.ownerId, user.id)))
      .for('update');
    if (!world) throw new ApiError('NOT_FOUND', 404, 'Мир не найден');
    if (world.revision !== command.expectedRevision) {
      throw new ApiError('REVISION_CONFLICT', 409, 'Мир изменился, обновите снапшот');
    }

    const [player] = await t
      .select()
      .from(worldPlayers)
      .where(and(eq(worldPlayers.worldId, worldId), eq(worldPlayers.userId, user.id)))
      .for('update');
    if (!player) throw new ApiError('NOT_FOUND', 404, 'Мир не найден');

    const [character] = await t
      .select()
      .from(characters)
      .where(and(eq(characters.worldId, worldId), eq(characters.userId, user.id)))
      .for('update');
    if (!character) throw new ApiError('INTERNAL', 500, 'Персонаж не найден');

    const [enemy] = await t
      .select()
      .from(roamingEnemies)
      .where(
        and(
          eq(roamingEnemies.id, command.enemyId),
          eq(roamingEnemies.worldId, worldId),
          eq(roamingEnemies.defeated, false),
        ),
      )
      .for('update');
    if (!enemy) throw new ApiError('NOT_FOUND', 404, 'Враг не найден');
    if (distance({ q: player.positionQ, r: player.positionR }, { q: enemy.q, r: enemy.r }) > 2) {
      throw new ApiError('VALIDATION_FAILED', 422, 'Враг вне зоны видимости');
    }
    if (!isExplored(Buffer.from(player.explored), { q: enemy.q, r: enemy.r }, world.radius)) {
      throw new ApiError('VALIDATION_FAILED', 422, 'Враг ещё не обнаружен');
    }

    const [active] = await t
      .select()
      .from(combatSessions)
      .where(
        and(
          eq(combatSessions.worldId, worldId),
          eq(combatSessions.userId, user.id),
          inArray(combatSessions.status, [...ACTIVE_STATUSES]),
        ),
      )
      .limit(1);
    if (active) throw new ApiError('COMBAT_STATE', 409, 'Сначала завершите текущий бой');

    const combatId = randomUUID();
    const state = createCombat({
      combatId,
      player: playerInput(character),
      enemies: createEncounter(world.seed, world.worldgenVersion, `roam:${enemy.id}`, {
        tier: character.level || 1,
        enemyKey: enemy.kind,
      }),
    });

    const [row] = await t
      .insert(combatSessions)
      .values({
        id: combatId,
        worldId,
        userId: user.id,
        status: state.status,
        state: state as unknown as Record<string, unknown>,
        roamEnemyId: enemy.id,
        revision: 0,
      })
      .returning();
    if (!row) throw new ApiError('INTERNAL', 500, 'Не удалось создать бой');

    const revision = world.revision + 1;
    const now = new Date();
    await t.update(worlds).set({ revision, updatedAt: now }).where(eq(worlds.id, worldId));
    await t
      .update(worldPlayers)
      .set({ lastPlayedAt: now })
      .where(and(eq(worldPlayers.worldId, worldId), eq(worldPlayers.userId, user.id)));

    const snapshot = await buildSnapshot(
      t,
      { ...world, revision, updatedAt: now },
      { ...player, lastPlayedAt: now },
      user.id,
    );
    const result: CombatResult = {
      combat: toCombatSnapshot(combatId, state, 0),
      snapshot,
    };

    await t.insert(commandLog).values({
      worldId,
      userId: user.id,
      commandId: command.commandId,
      commandType: 'roaming_combat_start',
      result: result as unknown as Record<string, unknown>,
    });

    return result;
  });
}

export async function startDungeonCombat(
  db: AppDatabase,
  user: { id: string },
  worldId: string,
  command: DungeonCombatStartCommand,
): Promise<CombatResult> {
  const [logged] = await db
    .select()
    .from(commandLog)
    .where(and(eq(commandLog.worldId, worldId), eq(commandLog.commandId, command.commandId)))
    .limit(1);
  if (logged) {
    const parsed = CombatResultSchema.safeParse(logged.result);
    if (!parsed.success) throw new ApiError('INTERNAL', 500, 'Повреждённый лог команды');
    return parsed.data;
  }

  return db.transaction(async (tx) => {
    const t = tx as unknown as AppDatabase;

    const [world] = await t
      .select()
      .from(worlds)
      .where(and(eq(worlds.id, worldId), eq(worlds.ownerId, user.id)))
      .for('update');
    if (!world) throw new ApiError('NOT_FOUND', 404, 'Мир не найден');
    if (world.revision !== command.expectedRevision) {
      throw new ApiError('REVISION_CONFLICT', 409, 'Мир изменился, обновите снапшот');
    }

    const [player] = await t
      .select()
      .from(worldPlayers)
      .where(and(eq(worldPlayers.worldId, worldId), eq(worldPlayers.userId, user.id)))
      .for('update');
    if (!player) throw new ApiError('NOT_FOUND', 404, 'Мир не найден');

    const [character] = await t
      .select()
      .from(characters)
      .where(and(eq(characters.worldId, worldId), eq(characters.userId, user.id)))
      .for('update');
    if (!character) throw new ApiError('INTERNAL', 500, 'Персонаж не найден');

    const [activeDungeon] = await t
      .select()
      .from(dungeonInstances)
      .where(
        and(
          eq(dungeonInstances.worldId, worldId),
          eq(dungeonInstances.userId, user.id),
          eq(dungeonInstances.active, true),
        ),
      )
      .for('update');
    if (!activeDungeon) throw new ApiError('NOT_FOUND', 404, 'Активное подземелье не найдено');

    const state = activeDungeon.state as unknown as DungeonState;
    const room = state.rooms.find((item) => item.id === command.roomId);
    if (!room) throw new ApiError('VALIDATION_FAILED', 422, 'Комната не найдена');
    if (room.id !== state.currentRoomId) {
      throw new ApiError('VALIDATION_FAILED', 422, 'Бой доступен только в текущей комнате');
    }
    if (room.monsters === 0 || room.cleared) {
      throw new ApiError('VALIDATION_FAILED', 422, 'В комнате нет монстров');
    }

    const [activeCombat] = await t
      .select()
      .from(combatSessions)
      .where(
        and(
          eq(combatSessions.worldId, worldId),
          eq(combatSessions.userId, user.id),
          inArray(combatSessions.status, [...ACTIVE_STATUSES]),
        ),
      )
      .limit(1);
    if (activeCombat) throw new ApiError('COMBAT_STATE', 409, 'Сначала завершите текущий бой');

    const combatId = randomUUID();
    const encounter = createEncounter(
      world.seed,
      world.worldgenVersion,
      `dungeon:${activeDungeon.id}:${room.id}`,
      {
        boss: room.kind === 'boss',
        group: room.kind === 'normal' && room.id % 3 === 1,
        tier: character.level || 1,
      },
    );
    const combatState = createCombat({
      combatId,
      player: playerInput(character),
      enemies: encounter,
    });

    await t.insert(combatSessions).values({
      id: combatId,
      worldId,
      userId: user.id,
      status: combatState.status,
      state: combatState as unknown as Record<string, unknown>,
      dungeonId: activeDungeon.id,
      roomId: room.id,
      revision: 0,
    });

    const revision = world.revision + 1;
    const now = new Date();
    await t.update(worlds).set({ revision, updatedAt: now }).where(eq(worlds.id, worldId));
    await t
      .update(worldPlayers)
      .set({ lastPlayedAt: now })
      .where(and(eq(worldPlayers.worldId, worldId), eq(worldPlayers.userId, user.id)));

    const snapshot = await buildSnapshot(
      t,
      { ...world, revision, updatedAt: now },
      { ...player, lastPlayedAt: now },
      user.id,
    );
    const result: CombatResult = {
      combat: toCombatSnapshot(combatId, combatState, 0),
      snapshot,
    };

    await t.insert(commandLog).values({
      worldId,
      userId: user.id,
      commandId: command.commandId,
      commandType: 'dungeon_combat_start',
      result: result as unknown as Record<string, unknown>,
    });

    return result;
  });
}

export async function combatAction(
  db: AppDatabase,
  user: { id: string },
  combatId: string,
  command: CombatCommand,
  ttlMinutes: number,
): Promise<CombatResult> {
  const [existing] = await db
    .select()
    .from(combatSessions)
    .where(and(eq(combatSessions.id, combatId), eq(combatSessions.userId, user.id)))
    .limit(1);
  if (!existing) throw new ApiError('NOT_FOUND', 404, 'Бой не найден');

  const [logged] = await db
    .select()
    .from(commandLog)
    .where(
      and(eq(commandLog.worldId, existing.worldId), eq(commandLog.commandId, command.commandId)),
    )
    .limit(1);
  if (logged) {
    const parsed = CombatResultSchema.safeParse(logged.result);
    if (!parsed.success) throw new ApiError('INTERNAL', 500, 'Повреждённый лог команды');
    return parsed.data;
  }

  return db.transaction(async (tx) => {
    const t = tx as unknown as AppDatabase;

    const [row] = await t
      .select()
      .from(combatSessions)
      .where(and(eq(combatSessions.id, combatId), eq(combatSessions.userId, user.id)))
      .for('update');
    if (!row) throw new ApiError('NOT_FOUND', 404, 'Бой не найден');
    assertFresh(row, ttlMinutes);
    if (row.revision !== command.expectedRevision) {
      throw new ApiError('REVISION_CONFLICT', 409, 'Бой изменился, обновите снапшот');
    }

    const state = row.state as unknown as CombatState;
    let next: CombatState;
    try {
      next = applyCombatAction(state, command.action);
    } catch (cause) {
      if (cause instanceof CombatError) {
        throw new ApiError('COMBAT_STATE', 409, cause.message);
      }
      throw cause;
    }

    const [character] = await t
      .select()
      .from(characters)
      .where(and(eq(characters.worldId, row.worldId), eq(characters.userId, user.id)))
      .for('update');
    if (!character) throw new ApiError('INTERNAL', 500, 'Персонаж не найден');

    const playerState = next.combatants.find((item) => item.side === 'player');
    if (playerState) {
      await t.update(characters).set({ hp: playerState.hp }).where(eq(characters.id, character.id));
    }

    let reward: RewardData | undefined;
    let worldRevision: number | null = null;
    const now = new Date();

    if (next.status === 'victory') {
      const [grant] = await t
        .select()
        .from(rewardGrants)
        .where(eq(rewardGrants.combatId, combatId))
        .limit(1);
      if (!grant) {
        reward = next.rewards ?? { xp: 0, gold: 0, items: [] };
        await grantVictory(t, combatId, character, reward);
        const [world] = await t
          .select()
          .from(worlds)
          .where(eq(worlds.id, row.worldId))
          .for('update');
        if (world) {
          worldRevision = world.revision + 1;
          await t
            .update(worlds)
            .set({ revision: worldRevision, updatedAt: now })
            .where(eq(worlds.id, row.worldId));
        }
        if (row.dungeonId && row.roomId !== null) {
          const [dungeon] = await t
            .select()
            .from(dungeonInstances)
            .where(eq(dungeonInstances.id, row.dungeonId))
            .for('update');
          if (dungeon) {
            try {
              const previous = dungeon.state as unknown as DungeonState;
              const wasBoss =
                previous.rooms.find((room) => room.id === row.roomId)?.kind === 'boss';
              const state = clearDungeonRoom(previous, row.roomId);
              await t
                .update(dungeonInstances)
                .set({ state: state as unknown as Record<string, unknown> })
                .where(eq(dungeonInstances.id, dungeon.id));
              if (wasBoss) {
                await advanceCharacterQuests(t, character, 'complete_dungeon', 1);
              }
            } catch (error) {
              if (!(error instanceof DungeonError)) throw error;
            }
          }
        }

        await advanceCharacterQuests(t, character, 'defeat_enemy', 1);
        await advanceCharacterQuests(t, character, 'earn_gold', reward.gold);
      }
    }

    if (next.status === 'victory' && row.roamEnemyId) {
      await t
        .update(roamingEnemies)
        .set({ defeated: true })
        .where(eq(roamingEnemies.id, row.roamEnemyId));
    }

    if (next.status === 'defeat') {
      const stats = statsForLevel(character.level || 1);
      await t.update(characters).set({ hp: stats.maxHp }).where(eq(characters.id, character.id));
      if (row.dungeonId) {
        const [dungeon] = await t
          .select()
          .from(dungeonInstances)
          .where(eq(dungeonInstances.id, row.dungeonId))
          .for('update');
        if (dungeon) {
          const state = resetDungeonToEntrance(dungeon.state as unknown as DungeonState);
          await t
            .update(dungeonInstances)
            .set({ state: state as unknown as Record<string, unknown> })
            .where(eq(dungeonInstances.id, dungeon.id));
        }
      } else {
        await t
          .update(worldPlayers)
          .set({ positionQ: 0, positionR: 0, lastPlayedAt: now })
          .where(and(eq(worldPlayers.worldId, row.worldId), eq(worldPlayers.userId, user.id)));
      }
      const [world] = await t.select().from(worlds).where(eq(worlds.id, row.worldId)).for('update');
      if (world) {
        worldRevision = world.revision + 1;
        await t
          .update(worlds)
          .set({ revision: worldRevision, updatedAt: now })
          .where(eq(worlds.id, row.worldId));
      }
    }

    const revision = row.revision + 1;
    await t
      .update(combatSessions)
      .set({
        status: next.status,
        state: next as unknown as Record<string, unknown>,
        revision,
        updatedAt: now,
      })
      .where(eq(combatSessions.id, combatId));

    const { world, player } = await loadWorldForCombat(t, row.worldId, user.id);
    const snapshot = await buildSnapshot(t, world, player, user.id);

    const result: CombatResult = {
      combat: toCombatSnapshot(combatId, next, revision),
      snapshot,
      ...(reward
        ? {
            reward: {
              xp: reward.xp,
              gold: reward.gold,
              items: [...reward.items],
            },
          }
        : {}),
    };

    await t.insert(commandLog).values({
      worldId: row.worldId,
      userId: user.id,
      commandId: command.commandId,
      commandType: 'combat_action',
      result: result as unknown as Record<string, unknown>,
    });

    return result;
  });
}

export async function getActiveCombat(
  db: AppDatabase,
  user: { id: string },
  worldId: string,
  ttlMinutes: number,
): Promise<{ combat: CombatSnapshot | null }> {
  const [row] = await db
    .select()
    .from(combatSessions)
    .where(
      and(
        eq(combatSessions.worldId, worldId),
        eq(combatSessions.userId, user.id),
        inArray(combatSessions.status, [...ACTIVE_STATUSES]),
      ),
    )
    .orderBy(desc(combatSessions.updatedAt))
    .limit(1);

  if (!row) return { combat: null };
  assertFresh(row, ttlMinutes);
  const state = row.state as unknown as CombatState;
  return { combat: toCombatSnapshot(row.id, state, row.revision) };
}

export async function getCombat(
  db: AppDatabase,
  user: { id: string },
  combatId: string,
  ttlMinutes: number,
): Promise<CombatResult> {
  const [row] = await db
    .select()
    .from(combatSessions)
    .where(and(eq(combatSessions.id, combatId), eq(combatSessions.userId, user.id)))
    .limit(1);
  if (!row) throw new ApiError('NOT_FOUND', 404, 'Бой не найден');
  assertFresh(row, ttlMinutes);

  const { world, player } = await loadWorldForCombat(db, row.worldId, user.id);
  const snapshot = await buildSnapshot(db, world, player, user.id);
  const state = row.state as unknown as CombatState;

  return {
    combat: toCombatSnapshot(combatId, state, row.revision),
    snapshot,
  };
}
