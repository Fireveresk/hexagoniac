import { randomBytes, randomUUID } from 'node:crypto';

import {
  type AcceptQuestCommand,
  type ActiveDungeonResult,
  type BuyItemCommand,
  type ClaimQuestCommand,
  type DungeonEnterCommand,
  type DungeonExitCommand,
  type DungeonLootCommand,
  type DungeonLootResult,
  DungeonLootResultSchema,
  type DungeonMoveCommand,
  type DungeonSnapshot,
  DungeonSnapshotSchema,
  type DungeonTransitionResult,
  DungeonTransitionResultSchema,
  type EquipItemCommand,
  type EventKind,
  type EventResolveResult,
  EventResolveResultSchema,
  type InventoryResult,
  type MoveCommand,
  type QuestAcceptResult,
  QuestAcceptResultSchema,
  type QuestClaimResult,
  QuestClaimResultSchema,
  type QuestListResult,
  type QuestStatus,
  type QuestView,
  type Reward,
  type ShopBuyResult,
  ShopBuyResultSchema,
  type ShopCatalog,
  type UseItemCommand,
  type WorldSnapshot,
  WorldSnapshotSchema,
  type WorldSummary,
} from '@hexrealms/game-contracts';
import {
  type CharacterRow,
  characters,
  commandLog,
  type DungeonInstanceRow,
  dungeonInstances,
  inventoryItems,
  roamingEnemies,
  type UserRow,
  users,
  worldCreations,
  worldEvents,
  type WorldPlayerRow,
  worldPlayers,
  type WorldRow,
  worlds,
} from '@hexrealms/game-db';
import {
  acceptQuestState,
  activeEquipmentSets,
  advanceQuestProgress,
  claimQuestState,
  createDungeonState,
  createExploredBitmap,
  createStream,
  DEFAULT_DUNGEON_RULES,
  DEFAULT_EVENT_RULES,
  DungeonError,
  type DungeonRules,
  type DungeonState,
  EQUIPMENT,
  eventAt,
  type EventPlacement,
  type EventRules,
  exploreAround,
  generateDungeon,
  type GeneratedWorld,
  generateWorld,
  isEquippable,
  isExplored,
  lootDungeonChest,
  moveDungeon,
  nextRoamingStep,
  normalizeQuestState,
  placeEvents,
  projectFog,
  questById,
  QUESTS,
  shopCatalog,
  shopPrice,
  spawnRoamingEnemies,
  statsForLevel,
  statsWithEquipment,
} from '@hexrealms/game-domain/server';
import { and, desc, eq, sql } from 'drizzle-orm';

import type { AppDatabase } from './db.js';
import { ApiError } from './errors.js';

export const MVP_WORLD_RADIUS = 12;
const START = { q: 0, r: 0 } as const;

interface WorldRuntime {
  readonly generated: GeneratedWorld;
  readonly events: Map<string, EventPlacement>;
}

export interface RewardRules {
  readonly treasureGoldMin: number;
  readonly treasureGoldMax: number;
  readonly chestGoldMin: number;
  readonly chestGoldMax: number;
}

export const DEFAULT_REWARD_RULES: RewardRules = {
  treasureGoldMin: 10,
  treasureGoldMax: 25,
  chestGoldMin: 5,
  chestGoldMax: 15,
};

let eventRules: EventRules = DEFAULT_EVENT_RULES;
let rewardRules: RewardRules = DEFAULT_REWARD_RULES;
let dungeonRules: DungeonRules = DEFAULT_DUNGEON_RULES;
let worldRadius = MVP_WORLD_RADIUS;

/** Параметры сценария применяются один раз при старте (после валидации пака). */
export function configureWorldContent(content: {
  events: EventRules;
  rewards: RewardRules;
  dungeon: DungeonRules;
  worldRadius: number;
}): void {
  eventRules = content.events;
  rewardRules = content.rewards;
  dungeonRules = content.dungeon;
  worldRadius = content.worldRadius;
}

const worldCache = new Map<string, WorldRuntime>();
const WORLD_CACHE_LIMIT = 200;

/** Мир и события неизменны для (seed, version): кэшируем, чтобы не считать на каждый запрос. */
function worldRuntime(world: WorldRow): WorldRuntime {
  const cached = worldCache.get(world.id);
  if (cached) return cached;

  const generated = generateWorld({
    seed: world.seed,
    radius: world.radius,
    worldgenVersion: world.worldgenVersion,
  });
  const runtime: WorldRuntime = {
    generated,
    events: placeEvents(generated, world.seed, eventRules),
  };

  worldCache.set(world.id, runtime);
  if (worldCache.size > WORLD_CACHE_LIMIT) {
    const oldest = worldCache.keys().next().value;
    if (oldest !== undefined) worldCache.delete(oldest);
  }
  return runtime;
}

export async function ensureUser(db: AppDatabase, authSub: string): Promise<UserRow> {
  await db
    .insert(users)
    .values({ authSub, displayName: authSub.slice(0, 64) })
    .onConflictDoNothing({ target: users.authSub });

  const [user] = await db.select().from(users).where(eq(users.authSub, authSub)).limit(1);
  if (!user) throw new ApiError('INTERNAL', 500, 'Не удалось получить пользователя');
  return user;
}

async function requireWorld(db: AppDatabase, worldId: string, userId: string): Promise<WorldRow> {
  const [world] = await db
    .select()
    .from(worlds)
    .where(and(eq(worlds.id, worldId), eq(worlds.ownerId, userId)))
    .limit(1);
  if (!world) throw new ApiError('NOT_FOUND', 404, 'Мир не найден');
  return world;
}

export function getEventRules(): EventRules {
  return eventRules;
}

export async function buildSnapshot(
  db: AppDatabase,
  world: WorldRow,
  player: WorldPlayerRow,
  userId: string,
): Promise<WorldSnapshot> {
  const [character] = await db
    .select()
    .from(characters)
    .where(and(eq(characters.worldId, world.id), eq(characters.userId, userId)))
    .limit(1);

  const { generated, events } = worldRuntime(world);
  const resolved = await db
    .select({ eventKey: worldEvents.eventKey })
    .from(worldEvents)
    .where(eq(worldEvents.worldId, world.id));
  const resolvedKeys = new Set(resolved.map((row) => row.eventKey));

  const projection = projectFog(generated, {
    position: { q: player.positionQ, r: player.positionR },
    explored: Buffer.from(player.explored),
    events,
  });
  const visible = new Set(
    projection.cells
      .filter((cell) => cell.state === 'visible')
      .map((cell) => `${cell.coord.q},${cell.coord.r}`),
  );
  const roaming = await db
    .select()
    .from(roamingEnemies)
    .where(and(eq(roamingEnemies.worldId, world.id), eq(roamingEnemies.defeated, false)))
    .orderBy(roamingEnemies.id);

  return WorldSnapshotSchema.parse({
    worldId: world.id,
    worldgenVersion: world.worldgenVersion,
    revision: world.revision,
    position: { q: player.positionQ, r: player.positionR },
    extent: projection.extent,
    character: {
      id: character?.id ?? `character-${world.id}`,
      name: character?.name ?? 'Wanderer',
      level: character?.level ?? 1,
      hp: character?.hp ?? 10,
      maxHp: character?.maxHp ?? 10,
      gold: character?.gold ?? 0,
      xp: character?.xp ?? 0,
      attributes: {
        attack: character?.attributes?.attack ?? statsForLevel(character?.level ?? 1).attack,
        defense: character?.attributes?.defense ?? statsForLevel(character?.level ?? 1).defense,
        speed: character?.attributes?.speed ?? statsForLevel(character?.level ?? 1).speed,
      },
      equipment: character?.equipment ?? [],
      equipmentSets: activeEquipmentSets(character?.equipment ?? []),
    },
    cells: projection.cells.map((cell) => ({
      coord: cell.coord,
      terrain: cell.terrain,
      state: cell.state,
      ...(cell.eventId && !resolvedKeys.has(cell.eventId)
        ? { eventId: cell.eventId, eventKind: cell.eventKind }
        : {}),
    })),
    legalMoves: projection.legalMoves.map((move) => ({ q: move.q, r: move.r })),
    roamingEnemies: roaming
      .filter((enemy) => visible.has(`${enemy.q},${enemy.r}`))
      .map((enemy) => ({
        id: enemy.id,
        kind: enemy.kind,
        coord: { q: enemy.q, r: enemy.r },
      })),
  });
}

export async function createWorld(
  db: AppDatabase,
  user: UserRow,
  commandId: string,
): Promise<WorldSnapshot> {
  const [existing] = await db
    .select()
    .from(worldCreations)
    .where(and(eq(worldCreations.userId, user.id), eq(worldCreations.commandId, commandId)))
    .limit(1);
  if (existing) return getWorldSnapshot(db, user.id, existing.worldId);

  const seed = randomBytes(32).toString('hex');
  const generated = generateWorld({
    seed,
    radius: worldRadius,
  });
  const explored = createExploredBitmap(generated.radius);
  exploreAround(explored, START, generated.radius);

  try {
    return await db.transaction(async (tx) => {
      const t = tx as unknown as AppDatabase;

      const [world] = await t
        .insert(worlds)
        .values({
          ownerId: user.id,
          seed,
          worldgenVersion: generated.worldgenVersion,
          radius: generated.radius,
        })
        .returning();
      if (!world) throw new ApiError('INTERNAL', 500, 'Не удалось создать мир');

      await t.insert(worldPlayers).values({
        worldId: world.id,
        userId: user.id,
        positionQ: START.q,
        positionR: START.r,
        explored,
      });

      const player = {
        worldId: world.id,
        userId: user.id,
        positionQ: START.q,
        positionR: START.r,
        explored,
        lastPlayedAt: new Date(),
      };

      await t.insert(characters).values({
        id: randomUUID(),
        worldId: world.id,
        userId: user.id,
        name: 'Wanderer',
      });
      await t.insert(worldCreations).values({ userId: user.id, commandId, worldId: world.id });

      const placements = placeEvents(generated, world.seed, eventRules);
      const spawns = spawnRoamingEnemies(
        world.seed,
        world.worldgenVersion,
        generated.cells,
        [...placements.keys()].map((key) => {
          const [q, r] = key.split(',').map(Number);
          return { q: q ?? 0, r: r ?? 0 };
        }),
      );
      if (spawns.length > 0) {
        await t.insert(roamingEnemies).values(
          spawns.map((spawn) => ({
            worldId: world.id,
            kind: spawn.kind,
            q: spawn.q,
            r: spawn.r,
          })),
        );
      }

      return buildSnapshot(t, world, player, user.id);
    });
  } catch (error) {
    // Гонка двух одинаковых commandId: второй запрос переиспользует созданный мир.
    const [link] = await db
      .select()
      .from(worldCreations)
      .where(and(eq(worldCreations.userId, user.id), eq(worldCreations.commandId, commandId)))
      .limit(1);
    if (link) return getWorldSnapshot(db, user.id, link.worldId);
    throw error;
  }
}

export async function listWorlds(db: AppDatabase, userId: string): Promise<WorldSummary[]> {
  const rows = await db
    .select({
      worldId: worlds.id,
      radius: worlds.radius,
      revision: worlds.revision,
      lastPlayedAt: worldPlayers.lastPlayedAt,
    })
    .from(worlds)
    .innerJoin(
      worldPlayers,
      and(eq(worldPlayers.worldId, worlds.id), eq(worldPlayers.userId, userId)),
    )
    .where(eq(worlds.ownerId, userId))
    .orderBy(desc(worldPlayers.lastPlayedAt));

  return rows.map((row) => ({
    worldId: row.worldId,
    radius: row.radius,
    revision: row.revision,
    lastPlayedAt: row.lastPlayedAt.toISOString(),
  }));
}

export async function getWorldSnapshot(
  db: AppDatabase,
  userId: string,
  worldId: string,
): Promise<WorldSnapshot> {
  const world = await requireWorld(db, worldId, userId);
  const [player] = await db
    .select()
    .from(worldPlayers)
    .where(and(eq(worldPlayers.worldId, worldId), eq(worldPlayers.userId, userId)))
    .limit(1);
  if (!player) throw new ApiError('NOT_FOUND', 404, 'Мир не найден');
  return buildSnapshot(db, world, player, userId);
}

export async function moveInWorld(
  db: AppDatabase,
  user: UserRow,
  worldId: string,
  command: MoveCommand,
): Promise<WorldSnapshot> {
  await requireWorld(db, worldId, user.id);

  const [logged] = await db
    .select()
    .from(commandLog)
    .where(and(eq(commandLog.worldId, worldId), eq(commandLog.commandId, command.commandId)))
    .limit(1);
  if (logged) {
    const parsed = WorldSnapshotSchema.safeParse(logged.result);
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

    const { generated } = worldRuntime(world);
    const explored = Buffer.from(player.explored);
    const projection = projectFog(generated, {
      position: { q: player.positionQ, r: player.positionR },
      explored,
    });

    const legal = projection.legalMoves.some(
      (move) => move.q === command.to.q && move.r === command.to.r,
    );
    if (!legal) throw new ApiError('VALIDATION_FAILED', 422, 'Недопустимый шаг');

    exploreAround(explored, command.to, world.radius);
    const revision = world.revision + 1;
    const now = new Date();

    await t.update(worlds).set({ revision, updatedAt: now }).where(eq(worlds.id, worldId));
    await t
      .update(worldPlayers)
      .set({
        positionQ: command.to.q,
        positionR: command.to.r,
        explored,
        lastPlayedAt: now,
      })
      .where(and(eq(worldPlayers.worldId, worldId), eq(worldPlayers.userId, user.id)));

    const enemies = await t
      .select()
      .from(roamingEnemies)
      .where(and(eq(roamingEnemies.worldId, worldId), eq(roamingEnemies.defeated, false)))
      .orderBy(roamingEnemies.id);
    const occupied: Array<{ q: number; r: number }> = [];
    for (const enemy of enemies) {
      const next = nextRoamingStep(
        world.seed,
        world.worldgenVersion,
        enemy.id,
        { q: enemy.q, r: enemy.r },
        revision,
        generated.cells,
        occupied,
        { q: command.to.q, r: command.to.r },
      );
      occupied.push(next);
      if (next.q !== enemy.q || next.r !== enemy.r) {
        await t
          .update(roamingEnemies)
          .set({ q: next.q, r: next.r })
          .where(eq(roamingEnemies.id, enemy.id));
      }
    }

    const snapshot = await buildSnapshot(
      t,
      { ...world, revision, updatedAt: now },
      { ...player, positionQ: command.to.q, positionR: command.to.r, explored },
      user.id,
    );

    await t.insert(commandLog).values({
      worldId,
      userId: user.id,
      commandId: command.commandId,
      commandType: 'move',
      result: snapshot as unknown as Record<string, unknown>,
    });

    return snapshot;
  });
}

const EVENT_ID_PATTERN = /^event:(-?\d+),(-?\d+)$/;
const CHEST_ITEMS = [
  'iron-sword',
  'steel-sword',
  'elven-bow',
  'silver-dagger',
  'leather-armor',
  'chainmail',
  'tower-shield',
  'healing-herb',
  'greater-healing-herb',
] as const;
const ITEM_HEAL: Readonly<Record<string, number>> = {
  'healing-herb': 8,
  'greater-healing-herb': 16,
};

function parseEventId(eventId: string): { q: number; r: number } {
  const match = EVENT_ID_PATTERN.exec(eventId);
  if (!match) throw new ApiError('VALIDATION_FAILED', 422, 'Некорректный идентификатор события');
  return { q: Number(match[1]), r: Number(match[2]) };
}

export async function resolveEvent(
  db: AppDatabase,
  user: UserRow,
  worldId: string,
  eventId: string,
  command: { commandId: string; expectedRevision: number },
): Promise<EventResolveResult> {
  const coord = parseEventId(eventId);
  await requireWorld(db, worldId, user.id);

  const [logged] = await db
    .select()
    .from(commandLog)
    .where(and(eq(commandLog.worldId, worldId), eq(commandLog.commandId, command.commandId)))
    .limit(1);
  if (logged) {
    const parsed = EventResolveResultSchema.safeParse(logged.result);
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

    const { generated } = worldRuntime(world);
    const cell = generated.cells.find((item) => item.q === coord.q && item.r === coord.r);
    if (!cell) throw new ApiError('VALIDATION_FAILED', 422, 'Событие вне мира');

    const placement = eventAt(world.seed, world.worldgenVersion, coord, cell.passable, eventRules);
    if (!placement || placement.id !== eventId) {
      throw new ApiError('VALIDATION_FAILED', 422, 'Событие не найдено');
    }

    if (!isExplored(Buffer.from(player.explored), coord, world.radius)) {
      throw new ApiError('VALIDATION_FAILED', 422, 'Событие ещё не обнаружено');
    }

    const [alreadyResolved] = await t
      .select()
      .from(worldEvents)
      .where(and(eq(worldEvents.worldId, worldId), eq(worldEvents.eventKey, eventId)))
      .limit(1);
    if (alreadyResolved) throw new ApiError('EVENT_RESOLVED', 409, 'Событие уже разрешено');

    const kind: EventKind = placement.kind;
    if (kind === 'battle' || kind === 'ambush' || kind === 'dungeon_entrance') {
      throw new ApiError(
        'EVENT_UNAVAILABLE',
        409,
        'Это событие обрабатывается боем или подземельем',
      );
    }

    const rng = createStream(world.seed, world.worldgenVersion, 'loot', eventId);
    const isShrine = kind === 'shrine';
    const rewards: Reward = isShrine
      ? { gold: 0, items: [] }
      : kind === 'treasure'
        ? { gold: rng.nextInt(rewardRules.treasureGoldMin, rewardRules.treasureGoldMax), items: [] }
        : {
            gold: rng.nextInt(rewardRules.chestGoldMin, rewardRules.chestGoldMax),
            items: [{ itemKey: rng.pick(CHEST_ITEMS), quantity: 1 }],
          };
    const heal = isShrine
      ? Math.min(5, Math.max(0, statsForLevel(character.level || 1).maxHp - character.hp))
      : 0;

    await t
      .update(characters)
      .set({
        gold: character.gold + rewards.gold,
        ...(isShrine ? { hp: character.hp + heal } : {}),
      })
      .where(eq(characters.id, character.id));

    for (const item of rewards.items) {
      await t
        .insert(inventoryItems)
        .values({
          characterId: character.id,
          itemKey: item.itemKey,
          quantity: item.quantity,
        })
        .onConflictDoUpdate({
          target: [inventoryItems.characterId, inventoryItems.itemKey],
          set: { quantity: sql`${inventoryItems.quantity} + ${item.quantity}` },
        });
    }

    await advanceCharacterQuests(t, character, 'earn_gold', rewards.gold);

    await t.insert(worldEvents).values({
      worldId,
      eventKey: eventId,
      payload: { kind, rewards, heal, commandId: command.commandId },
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

    const result: EventResolveResult = {
      snapshot,
      resolution: { eventId, kind, rewards, ...(isShrine ? { heal } : {}) },
    };

    await t.insert(commandLog).values({
      worldId,
      userId: user.id,
      commandId: command.commandId,
      commandType: 'resolve_event',
      result: result as unknown as Record<string, unknown>,
    });

    return result;
  });
}

function toDungeonSnapshot(instance: DungeonInstanceRow): DungeonSnapshot {
  const state = instance.state as unknown as DungeonState;
  return DungeonSnapshotSchema.parse({
    dungeonId: instance.id,
    worldId: instance.worldId,
    eventId: instance.dungeonKey,
    entrance: { q: instance.entranceQ, r: instance.entranceR },
    currentRoomId: state.currentRoomId,
    rooms: state.rooms,
    active: instance.active,
    completed: state.completed ?? false,
  });
}

export async function enterDungeon(
  db: AppDatabase,
  user: UserRow,
  worldId: string,
  command: DungeonEnterCommand,
): Promise<DungeonTransitionResult> {
  const coord = parseEventId(command.eventId);
  await requireWorld(db, worldId, user.id);

  const [logged] = await db
    .select()
    .from(commandLog)
    .where(and(eq(commandLog.worldId, worldId), eq(commandLog.commandId, command.commandId)))
    .limit(1);
  if (logged) {
    const parsed = DungeonTransitionResultSchema.safeParse(logged.result);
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

    const { generated } = worldRuntime(world);
    const cell = generated.cells.find((item) => item.q === coord.q && item.r === coord.r);
    if (!cell) throw new ApiError('VALIDATION_FAILED', 422, 'Событие вне мира');

    const placement = eventAt(world.seed, world.worldgenVersion, coord, cell.passable, eventRules);
    if (!placement || placement.kind !== 'dungeon_entrance') {
      throw new ApiError('VALIDATION_FAILED', 422, 'Это не вход в подземелье');
    }
    if (!isExplored(Buffer.from(player.explored), coord, world.radius)) {
      throw new ApiError('VALIDATION_FAILED', 422, 'Событие ещё не обнаружено');
    }

    const [active] = await t
      .select()
      .from(dungeonInstances)
      .where(
        and(
          eq(dungeonInstances.worldId, worldId),
          eq(dungeonInstances.userId, user.id),
          eq(dungeonInstances.active, true),
        ),
      )
      .limit(1);
    if (active) {
      if (active.dungeonKey !== command.eventId) {
        throw new ApiError('DUNGEON_ACTIVE', 409, 'Сначала выйдите из текущего подземелья');
      }
      return {
        snapshot: await buildSnapshot(t, world, player, user.id),
        dungeon: toDungeonSnapshot(active),
      };
    }

    const [existing] = await t
      .select()
      .from(dungeonInstances)
      .where(
        and(
          eq(dungeonInstances.worldId, worldId),
          eq(dungeonInstances.userId, user.id),
          eq(dungeonInstances.dungeonKey, command.eventId),
        ),
      )
      .limit(1);

    let instance: DungeonInstanceRow;
    if (existing) {
      await t
        .update(dungeonInstances)
        .set({ active: true })
        .where(eq(dungeonInstances.id, existing.id));
      instance = { ...existing, active: true };
    } else {
      const definition = generateDungeon(
        world.seed,
        world.worldgenVersion,
        command.eventId,
        dungeonRules,
      );
      const state = createDungeonState(definition);
      const [created] = await t
        .insert(dungeonInstances)
        .values({
          worldId,
          userId: user.id,
          dungeonKey: command.eventId,
          entranceQ: coord.q,
          entranceR: coord.r,
          state: state as unknown as Record<string, unknown>,
          active: true,
        })
        .returning();
      if (!created) throw new ApiError('INTERNAL', 500, 'Не удалось создать подземелье');
      instance = created;
    }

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
    const result: DungeonTransitionResult = {
      snapshot,
      dungeon: toDungeonSnapshot(instance),
    };

    await t.insert(commandLog).values({
      worldId,
      userId: user.id,
      commandId: command.commandId,
      commandType: 'dungeon_enter',
      result: result as unknown as Record<string, unknown>,
    });

    return result;
  });
}

function throwDungeonError(error: unknown): never {
  if (error instanceof DungeonError) {
    throw new ApiError('VALIDATION_FAILED', 422, error.message);
  }
  throw error;
}

export async function moveInDungeon(
  db: AppDatabase,
  user: UserRow,
  worldId: string,
  command: DungeonMoveCommand,
): Promise<DungeonTransitionResult> {
  await requireWorld(db, worldId, user.id);

  const [logged] = await db
    .select()
    .from(commandLog)
    .where(and(eq(commandLog.worldId, worldId), eq(commandLog.commandId, command.commandId)))
    .limit(1);
  if (logged) {
    const parsed = DungeonTransitionResultSchema.safeParse(logged.result);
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

    const [active] = await t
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
    if (!active) throw new ApiError('NOT_FOUND', 404, 'Активное подземелье не найдено');

    let nextState: DungeonState;
    try {
      nextState = moveDungeon(active.state as unknown as DungeonState, command.roomId);
    } catch (error) {
      throwDungeonError(error);
    }

    await t
      .update(dungeonInstances)
      .set({ state: nextState as unknown as Record<string, unknown> })
      .where(eq(dungeonInstances.id, active.id));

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
    const result: DungeonTransitionResult = {
      snapshot,
      dungeon: toDungeonSnapshot({
        ...active,
        state: nextState as unknown as Record<string, unknown>,
      }),
    };

    await t.insert(commandLog).values({
      worldId,
      userId: user.id,
      commandId: command.commandId,
      commandType: 'dungeon_move',
      result: result as unknown as Record<string, unknown>,
    });

    return result;
  });
}

export async function lootDungeon(
  db: AppDatabase,
  user: UserRow,
  worldId: string,
  command: DungeonLootCommand,
): Promise<DungeonLootResult> {
  await requireWorld(db, worldId, user.id);

  const [logged] = await db
    .select()
    .from(commandLog)
    .where(and(eq(commandLog.worldId, worldId), eq(commandLog.commandId, command.commandId)))
    .limit(1);
  if (logged) {
    const parsed = DungeonLootResultSchema.safeParse(logged.result);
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

    const [active] = await t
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
    if (!active) throw new ApiError('NOT_FOUND', 404, 'Активное подземелье не найдено');

    let nextState: DungeonState;
    try {
      nextState = lootDungeonChest(active.state as unknown as DungeonState, command.roomId);
    } catch (error) {
      throwDungeonError(error);
    }

    const rng = createStream(
      world.seed,
      world.worldgenVersion,
      'loot',
      `dungeon:${active.id}:${command.roomId}`,
    );
    const reward: Reward = {
      gold: rng.nextInt(rewardRules.chestGoldMin, rewardRules.chestGoldMax),
      items: [{ itemKey: rng.pick(CHEST_ITEMS), quantity: 1 }],
    };

    await t
      .update(characters)
      .set({ gold: character.gold + reward.gold })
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

    await t
      .update(dungeonInstances)
      .set({ state: nextState as unknown as Record<string, unknown> })
      .where(eq(dungeonInstances.id, active.id));

    const revision = world.revision + 1;
    const now = new Date();
    await t.update(worlds).set({ revision, updatedAt: now }).where(eq(worlds.id, worldId));
    await t
      .update(worldPlayers)
      .set({ lastPlayedAt: now })
      .where(and(eq(worldPlayers.worldId, worldId), eq(worldPlayers.userId, user.id)));

    await advanceCharacterQuests(t, character, 'earn_gold', reward.gold);

    const snapshot = await buildSnapshot(
      t,
      { ...world, revision, updatedAt: now },
      { ...player, lastPlayedAt: now },
      user.id,
    );
    const result: DungeonLootResult = {
      snapshot,
      dungeon: toDungeonSnapshot({
        ...active,
        state: nextState as unknown as Record<string, unknown>,
      }),
      reward: { gold: reward.gold, items: reward.items },
    };

    await t.insert(commandLog).values({
      worldId,
      userId: user.id,
      commandId: command.commandId,
      commandType: 'dungeon_loot',
      result: result as unknown as Record<string, unknown>,
    });

    return result;
  });
}

export async function exitDungeon(
  db: AppDatabase,
  user: UserRow,
  worldId: string,
  command: DungeonExitCommand,
): Promise<DungeonTransitionResult> {
  await requireWorld(db, worldId, user.id);

  const [logged] = await db
    .select()
    .from(commandLog)
    .where(and(eq(commandLog.worldId, worldId), eq(commandLog.commandId, command.commandId)))
    .limit(1);
  if (logged) {
    const parsed = DungeonTransitionResultSchema.safeParse(logged.result);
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

    const [active] = await t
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
    if (!active) throw new ApiError('NOT_FOUND', 404, 'Активное подземелье не найдено');
    const dungeonState = active.state as unknown as DungeonState;
    if (dungeonState.currentRoomId !== 0 && !(dungeonState.completed ?? false)) {
      throw new ApiError(
        'VALIDATION_FAILED',
        422,
        'Выйти можно из входа или после победы над боссом',
      );
    }

    await t
      .update(dungeonInstances)
      .set({ active: false })
      .where(eq(dungeonInstances.id, active.id));

    const now = new Date();
    const revision = world.revision + 1;
    await t
      .update(worldPlayers)
      .set({
        positionQ: active.entranceQ,
        positionR: active.entranceR,
        lastPlayedAt: now,
      })
      .where(and(eq(worldPlayers.worldId, worldId), eq(worldPlayers.userId, user.id)));
    await t.update(worlds).set({ revision, updatedAt: now }).where(eq(worlds.id, worldId));

    const snapshot = await buildSnapshot(
      t,
      { ...world, revision, updatedAt: now },
      {
        ...player,
        positionQ: active.entranceQ,
        positionR: active.entranceR,
        lastPlayedAt: now,
      },
      user.id,
    );
    const result: DungeonTransitionResult = {
      snapshot,
      dungeon: toDungeonSnapshot({ ...active, active: false }),
    };

    await t.insert(commandLog).values({
      worldId,
      userId: user.id,
      commandId: command.commandId,
      commandType: 'dungeon_exit',
      result: result as unknown as Record<string, unknown>,
    });

    return result;
  });
}

export async function getActiveDungeon(
  db: AppDatabase,
  userId: string,
  worldId: string,
): Promise<ActiveDungeonResult> {
  await requireWorld(db, worldId, userId);
  const [active] = await db
    .select()
    .from(dungeonInstances)
    .where(
      and(
        eq(dungeonInstances.worldId, worldId),
        eq(dungeonInstances.userId, userId),
        eq(dungeonInstances.active, true),
      ),
    )
    .limit(1);
  return { dungeon: active ? toDungeonSnapshot(active) : null };
}

export async function getInventory(
  db: AppDatabase,
  userId: string,
  worldId: string,
): Promise<InventoryResult> {
  await requireWorld(db, worldId, userId);
  const [character] = await db
    .select()
    .from(characters)
    .where(and(eq(characters.worldId, worldId), eq(characters.userId, userId)))
    .limit(1);
  if (!character) throw new ApiError('NOT_FOUND', 404, 'Персонаж не найден');

  const items = await db
    .select()
    .from(inventoryItems)
    .where(eq(inventoryItems.characterId, character.id))
    .orderBy(inventoryItems.itemKey);

  return {
    gold: character.gold,
    items: items.map((item) => ({
      itemKey: item.itemKey,
      quantity: item.quantity,
      rarity: item.rarity,
    })),
    equipmentBonuses: Object.fromEntries(
      Object.entries(EQUIPMENT).map(([itemKey, bonus]) => [
        itemKey,
        {
          attack: bonus.attack ?? 0,
          defense: bonus.defense ?? 0,
          speed: bonus.speed ?? 0,
        },
      ]),
    ),
  };
}

function toQuestView(
  character: { readonly quests?: Record<string, unknown> },
  quest: (typeof QUESTS)[number],
): QuestView {
  const state = normalizeQuestState(character.quests);
  const progress = state[quest.id] ?? { progress: 0, claimed: false };
  const available = quest.autoAccept === false && progress.accepted !== true;
  const status: QuestStatus = progress.claimed
    ? 'claimed'
    : available
      ? 'available'
      : progress.progress >= quest.target
        ? 'completed'
        : 'active';
  return {
    id: quest.id,
    metric: quest.metric,
    progress: Math.min(progress.progress, quest.target),
    target: quest.target,
    status,
    reward: {
      gold: quest.rewardGold,
      items: [...quest.rewardItems],
    },
  };
}

function questViews(character: { readonly quests?: Record<string, unknown> }): QuestView[] {
  return QUESTS.map((quest) => toQuestView(character, quest));
}

export async function advanceCharacterQuests(
  t: AppDatabase,
  character: CharacterRow,
  metric: 'defeat_enemy' | 'complete_dungeon' | 'earn_gold',
  amount = 1,
): Promise<void> {
  const current = normalizeQuestState(character.quests);
  const next = advanceQuestProgress(current, metric, amount);
  if (JSON.stringify(current) === JSON.stringify(next)) return;
  await t.update(characters).set({ quests: next }).where(eq(characters.id, character.id));
  (character as { quests: Record<string, unknown> }).quests = next;
}

export async function getQuests(
  db: AppDatabase,
  userId: string,
  worldId: string,
): Promise<QuestListResult> {
  await requireWorld(db, worldId, userId);
  const [character] = await db
    .select()
    .from(characters)
    .where(and(eq(characters.worldId, worldId), eq(characters.userId, userId)))
    .limit(1);
  return { quests: character ? questViews(character) : [] };
}

export async function acceptQuest(
  db: AppDatabase,
  user: UserRow,
  worldId: string,
  questId: string,
  command: AcceptQuestCommand,
): Promise<QuestAcceptResult> {
  await requireWorld(db, worldId, user.id);
  const quest = questById(questId);
  if (!quest || quest.autoAccept !== false) {
    throw new ApiError('NOT_FOUND', 404, 'Квест не найден');
  }

  const [logged] = await db
    .select()
    .from(commandLog)
    .where(and(eq(commandLog.worldId, worldId), eq(commandLog.commandId, command.commandId)))
    .limit(1);
  if (logged) {
    const parsed = QuestAcceptResultSchema.safeParse(logged.result);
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

    const state = normalizeQuestState(character.quests);
    const progress = state[quest.id] ?? { progress: 0, claimed: false };
    if (progress.accepted === true || progress.claimed) {
      throw new ApiError('VALIDATION_FAILED', 422, 'Квест уже принят');
    }

    const nextState = acceptQuestState(state, quest);
    await t.update(characters).set({ quests: nextState }).where(eq(characters.id, character.id));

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
    const result: QuestAcceptResult = {
      snapshot,
      quest: toQuestView({ quests: nextState }, quest),
    };

    await t.insert(commandLog).values({
      worldId,
      userId: user.id,
      commandId: command.commandId,
      commandType: 'quest_accept',
      result: result as unknown as Record<string, unknown>,
    });

    return result;
  });
}

export async function claimQuest(
  db: AppDatabase,
  user: UserRow,
  worldId: string,
  questId: string,
  command: ClaimQuestCommand,
): Promise<QuestClaimResult> {
  await requireWorld(db, worldId, user.id);
  const quest = questById(questId);
  if (!quest) throw new ApiError('NOT_FOUND', 404, 'Квест не найден');

  const [logged] = await db
    .select()
    .from(commandLog)
    .where(and(eq(commandLog.worldId, worldId), eq(commandLog.commandId, command.commandId)))
    .limit(1);
  if (logged) {
    const parsed = QuestClaimResultSchema.safeParse(logged.result);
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

    const state = normalizeQuestState(character.quests);
    const progress = state[quest.id] ?? { progress: 0, claimed: false };
    if (progress.claimed) throw new ApiError('VALIDATION_FAILED', 422, 'Награда уже получена');
    if (progress.progress < quest.target) {
      throw new ApiError('VALIDATION_FAILED', 422, 'Квест ещё не выполнен');
    }

    const nextState = claimQuestState(state, quest);
    const gold = character.gold + quest.rewardGold;
    await t
      .update(characters)
      .set({ gold, quests: nextState })
      .where(eq(characters.id, character.id));

    for (const item of quest.rewardItems) {
      await t
        .insert(inventoryItems)
        .values({ characterId: character.id, itemKey: item.itemKey, quantity: item.quantity })
        .onConflictDoUpdate({
          target: [inventoryItems.characterId, inventoryItems.itemKey],
          set: { quantity: sql`${inventoryItems.quantity} + ${item.quantity}` },
        });
    }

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
    const result: QuestClaimResult = {
      snapshot,
      quest: toQuestView({ quests: nextState }, quest),
      reward: { gold: quest.rewardGold, items: [...quest.rewardItems] },
    };

    await t.insert(commandLog).values({
      worldId,
      userId: user.id,
      commandId: command.commandId,
      commandType: 'quest_claim',
      result: result as unknown as Record<string, unknown>,
    });

    return result;
  });
}

export async function getShop(
  db: AppDatabase,
  userId: string,
  worldId: string,
): Promise<ShopCatalog> {
  await requireWorld(db, worldId, userId);
  const [character] = await db
    .select()
    .from(characters)
    .where(and(eq(characters.worldId, worldId), eq(characters.userId, userId)))
    .limit(1);
  return {
    gold: character?.gold ?? 0,
    items: [...shopCatalog()],
  };
}

export async function buyItem(
  db: AppDatabase,
  user: UserRow,
  worldId: string,
  command: BuyItemCommand,
): Promise<ShopBuyResult> {
  await requireWorld(db, worldId, user.id);

  const [logged] = await db
    .select()
    .from(commandLog)
    .where(and(eq(commandLog.worldId, worldId), eq(commandLog.commandId, command.commandId)))
    .limit(1);
  if (logged) {
    const parsed = ShopBuyResultSchema.safeParse(logged.result);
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

    const price = shopPrice(command.itemKey);
    if (price === undefined) {
      throw new ApiError('VALIDATION_FAILED', 422, 'Такого товара нет в лавке');
    }
    if (character.gold < price) {
      throw new ApiError('VALIDATION_FAILED', 422, 'Недостаточно золота');
    }

    if (isEquippable(command.itemKey)) {
      const [owned] = await t
        .select()
        .from(inventoryItems)
        .where(
          and(
            eq(inventoryItems.characterId, character.id),
            eq(inventoryItems.itemKey, command.itemKey),
          ),
        )
        .limit(1);
      if (owned) throw new ApiError('VALIDATION_FAILED', 422, 'Этот предмет уже есть');
    }

    if (isEquippable(command.itemKey)) {
      await t
        .insert(inventoryItems)
        .values({ characterId: character.id, itemKey: command.itemKey, quantity: 1 });
    } else {
      await t
        .insert(inventoryItems)
        .values({ characterId: character.id, itemKey: command.itemKey, quantity: 1 })
        .onConflictDoUpdate({
          target: [inventoryItems.characterId, inventoryItems.itemKey],
          set: { quantity: sql`${inventoryItems.quantity} + 1` },
        });
    }

    const gold = character.gold - price;
    await t.update(characters).set({ gold }).where(eq(characters.id, character.id));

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
    const result: ShopBuyResult = {
      snapshot,
      itemKey: command.itemKey,
      price,
      gold,
    };

    await t.insert(commandLog).values({
      worldId,
      userId: user.id,
      commandId: command.commandId,
      commandType: 'shop_buy',
      result: result as unknown as Record<string, unknown>,
    });

    return result;
  });
}

export async function useItem(
  db: AppDatabase,
  user: UserRow,
  worldId: string,
  command: UseItemCommand,
): Promise<WorldSnapshot> {
  await requireWorld(db, worldId, user.id);

  const [logged] = await db
    .select()
    .from(commandLog)
    .where(and(eq(commandLog.worldId, worldId), eq(commandLog.commandId, command.commandId)))
    .limit(1);
  if (logged) {
    const parsed = WorldSnapshotSchema.safeParse(logged.result);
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

    if (!(command.itemKey in ITEM_HEAL)) {
      throw new ApiError('VALIDATION_FAILED', 422, 'Этот предмет нельзя использовать');
    }
    if (character.hp >= character.maxHp) {
      throw new ApiError('VALIDATION_FAILED', 422, 'Здоровье уже полное');
    }

    const [item] = await t
      .select()
      .from(inventoryItems)
      .where(
        and(
          eq(inventoryItems.characterId, character.id),
          eq(inventoryItems.itemKey, command.itemKey),
        ),
      )
      .for('update');
    if (!item || item.quantity < 1) {
      throw new ApiError('VALIDATION_FAILED', 422, 'Предмета нет в инвентаре');
    }

    if (item.quantity === 1) {
      await t.delete(inventoryItems).where(eq(inventoryItems.id, item.id));
    } else {
      await t
        .update(inventoryItems)
        .set({ quantity: item.quantity - 1 })
        .where(eq(inventoryItems.id, item.id));
    }

    const hp = Math.min(character.maxHp, character.hp + (ITEM_HEAL[command.itemKey] ?? 0));
    await t.update(characters).set({ hp }).where(eq(characters.id, character.id));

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
    await t.insert(commandLog).values({
      worldId,
      userId: user.id,
      commandId: command.commandId,
      commandType: 'use_item',
      result: snapshot as unknown as Record<string, unknown>,
    });

    return snapshot;
  });
}

export async function equipItem(
  db: AppDatabase,
  user: UserRow,
  worldId: string,
  command: EquipItemCommand,
): Promise<WorldSnapshot> {
  await requireWorld(db, worldId, user.id);

  const [logged] = await db
    .select()
    .from(commandLog)
    .where(and(eq(commandLog.worldId, worldId), eq(commandLog.commandId, command.commandId)))
    .limit(1);
  if (logged) {
    const parsed = WorldSnapshotSchema.safeParse(logged.result);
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

    if (!isEquippable(command.itemKey)) {
      throw new ApiError('VALIDATION_FAILED', 422, 'Этот предмет нельзя экипировать');
    }

    const equipment = character.equipment ?? [];
    if (equipment.includes(command.itemKey)) {
      throw new ApiError('VALIDATION_FAILED', 422, 'Предмет уже экипирован');
    }

    const [owned] = await t
      .select()
      .from(inventoryItems)
      .where(
        and(
          eq(inventoryItems.characterId, character.id),
          eq(inventoryItems.itemKey, command.itemKey),
        ),
      )
      .limit(1);
    if (!owned || owned.quantity <= 0) {
      throw new ApiError('VALIDATION_FAILED', 422, 'Предмета нет в инвентаре');
    }

    const nextEquipment = [...equipment, command.itemKey];
    const stats = statsWithEquipment(character.level || 1, nextEquipment);

    await t
      .update(characters)
      .set({
        equipment: nextEquipment,
        attributes: { attack: stats.attack, defense: stats.defense, speed: stats.speed },
      })
      .where(eq(characters.id, character.id));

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

    await t.insert(commandLog).values({
      worldId,
      userId: user.id,
      commandId: command.commandId,
      commandType: 'equip_item',
      result: snapshot as unknown as Record<string, unknown>,
    });

    return snapshot;
  });
}
