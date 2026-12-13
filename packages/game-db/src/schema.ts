import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/** bytea без преобразования: explored хранится как сырые байты битовой карты. */
const bytea = customType<{ data: Buffer; notNull: true; default: false }>({
  dataType() {
    return 'bytea';
  },
});

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  authSub: text('auth_sub').notNull().unique(),
  displayName: text('display_name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const worlds = pgTable(
  'worlds',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    seed: text('seed').notNull(),
    worldgenVersion: text('worldgen_version').notNull(),
    radius: integer('radius').notNull(),
    revision: bigint('revision', { mode: 'number' }).notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('worlds_owner_idx').on(table.ownerId)],
);

export const worldPlayers = pgTable(
  'world_players',
  {
    worldId: uuid('world_id')
      .notNull()
      .references(() => worlds.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    positionQ: integer('position_q').notNull().default(0),
    positionR: integer('position_r').notNull().default(0),
    explored: bytea('explored')
      .notNull()
      .default(sql`'\\x'::bytea`),
    lastPlayedAt: timestamp('last_played_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.worldId, table.userId] })],
);

export const characters = pgTable(
  'characters',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    worldId: uuid('world_id')
      .notNull()
      .references(() => worlds.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    level: integer('level').notNull().default(1),
    xp: integer('xp').notNull().default(0),
    hp: integer('hp').notNull().default(10),
    maxHp: integer('max_hp').notNull().default(10),
    gold: integer('gold').notNull().default(0),
    attributes: jsonb('attributes')
      .$type<Record<string, number>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    equipment: jsonb('equipment')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    quests: jsonb('quests')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('characters_world_user_idx').on(table.worldId, table.userId)],
);

export const worldEvents = pgTable(
  'world_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    worldId: uuid('world_id')
      .notNull()
      .references(() => worlds.id, { onDelete: 'cascade' }),
    eventKey: text('event_key').notNull(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }).notNull().defaultNow(),
    payload: jsonb('payload')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
  },
  (table) => [uniqueIndex('world_events_world_key_idx').on(table.worldId, table.eventKey)],
);

export const dungeonInstances = pgTable('dungeon_instances', {
  id: uuid('id').primaryKey().defaultRandom(),
  worldId: uuid('world_id')
    .notNull()
    .references(() => worlds.id, { onDelete: 'cascade' }),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  dungeonKey: text('dungeon_key').notNull(),
  entranceQ: integer('entrance_q').notNull(),
  entranceR: integer('entrance_r').notNull(),
  state: jsonb('state')
    .$type<Record<string, unknown>>()
    .notNull()
    .default(sql`'{}'::jsonb`),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const roamingEnemies = pgTable(
  'roaming_enemies',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    worldId: uuid('world_id')
      .notNull()
      .references(() => worlds.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    q: integer('q').notNull(),
    r: integer('r').notNull(),
    defeated: boolean('defeated').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('roaming_enemies_world_idx').on(table.worldId, table.defeated)],
);

export const combatSessions = pgTable('combat_sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  worldId: uuid('world_id')
    .notNull()
    .references(() => worlds.id, { onDelete: 'cascade' }),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  status: text('status').notNull().default('created'),
  state: jsonb('state')
    .$type<Record<string, unknown>>()
    .notNull()
    .default(sql`'{}'::jsonb`),
  dungeonId: uuid('dungeon_id').references(() => dungeonInstances.id, { onDelete: 'cascade' }),
  roomId: integer('room_id'),
  roamEnemyId: uuid('roam_enemy_id').references(() => roamingEnemies.id, { onDelete: 'set null' }),
  revision: bigint('revision', { mode: 'number' }).notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Награда за бой выдаётся ровно один раз: unique(combat_id). */
export const rewardGrants = pgTable('reward_grants', {
  id: uuid('id').primaryKey().defaultRandom(),
  combatId: uuid('combat_id')
    .notNull()
    .unique()
    .references(() => combatSessions.id, { onDelete: 'cascade' }),
  xp: integer('xp').notNull().default(0),
  gold: integer('gold').notNull().default(0),
  items: jsonb('items')
    .$type<Array<{ itemKey: string; quantity: number }>>()
    .notNull()
    .default(sql`'[]'::jsonb`),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const inventoryItems = pgTable(
  'inventory_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    characterId: uuid('character_id')
      .notNull()
      .references(() => characters.id, { onDelete: 'cascade' }),
    itemKey: text('item_key').notNull(),
    quantity: integer('quantity').notNull().default(1),
    rarity: text('rarity').notNull().default('common'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('inventory_character_item_idx').on(table.characterId, table.itemKey)],
);

/** Идемпотентность команд: повтор commandId не применяет эффект дважды. */
export const commandLog = pgTable(
  'command_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    worldId: uuid('world_id')
      .notNull()
      .references(() => worlds.id, { onDelete: 'cascade' }),
    commandId: uuid('command_id').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    commandType: text('command_type').notNull(),
    result: jsonb('result')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('command_log_world_command_idx').on(table.worldId, table.commandId)],
);

/** Идемпотентность создания мира: один commandId — один мир. */
export const worldCreations = pgTable(
  'world_creations',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    commandId: uuid('command_id').notNull(),
    worldId: uuid('world_id')
      .notNull()
      .references(() => worlds.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.commandId] })],
);

export const schema = {
  users,
  worlds,
  worldPlayers,
  characters,
  worldEvents,
  dungeonInstances,
  roamingEnemies,
  combatSessions,
  rewardGrants,
  inventoryItems,
  commandLog,
  worldCreations,
};

export type UserRow = typeof users.$inferSelect;
export type WorldRow = typeof worlds.$inferSelect;
export type WorldPlayerRow = typeof worldPlayers.$inferSelect;
export type CharacterRow = typeof characters.$inferSelect;
export type WorldEventRow = typeof worldEvents.$inferSelect;
export type DungeonInstanceRow = typeof dungeonInstances.$inferSelect;
export type RoamingEnemyRow = typeof roamingEnemies.$inferSelect;
export type CombatSessionRow = typeof combatSessions.$inferSelect;
export type RewardGrantRow = typeof rewardGrants.$inferSelect;
export type InventoryItemRow = typeof inventoryItems.$inferSelect;
export type CommandLogRow = typeof commandLog.$inferSelect;
