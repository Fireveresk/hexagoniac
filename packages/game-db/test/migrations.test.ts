import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { afterEach, describe, expect, it } from 'vitest';

import { createPgliteMigrationDatabase } from '../src/adapters/pglite.js';
import { applyMigrations, migrationStatus, splitSqlStatements } from '../src/index.js';
import {
  combatSessions,
  commandLog,
  rewardGrants,
  users,
  worldPlayers,
  worlds,
} from '../src/schema.js';

let pg: PGlite | undefined;

afterEach(async () => {
  await pg?.close();
  pg = undefined;
});

async function setup() {
  pg = new PGlite();
  const db = drizzle(pg);
  const applied = await applyMigrations(createPgliteMigrationDatabase(pg));
  return { db, applied, client: pg };
}

describe('migrations', () => {
  it('splits multi-statement SQL into individual requests', () => {
    expect(
      splitSqlStatements(`
        CREATE TABLE a (id integer);
        CREATE INDEX a_idx ON a (id);
      `),
    ).toEqual(['CREATE TABLE a (id integer)', 'CREATE INDEX a_idx ON a (id)']);
  });

  it('applies the init migration once and is idempotent', async () => {
    const { applied, client } = await setup();
    expect(applied).toEqual([
      '0001_init',
      '0002_world_creations',
      '0003_character_gold',
      '0004_dungeon_active',
      '0005_character_equipment',
      '0006_dungeon_combat',
      '0007_character_quests',
      '0008_roaming_enemies',
    ]);

    const second = await applyMigrations(createPgliteMigrationDatabase(client));
    expect(second).toEqual([]);

    const status = await migrationStatus(createPgliteMigrationDatabase(client));
    expect(status.applied).toEqual([
      '0001_init',
      '0002_world_creations',
      '0003_character_gold',
      '0004_dungeon_active',
      '0005_character_equipment',
      '0006_dungeon_combat',
      '0007_character_quests',
      '0008_roaming_enemies',
    ]);
    expect(status.pending).toEqual([]);
  });

  it('creates every documented table', async () => {
    const { client } = await setup();
    const result = await client.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'",
    );
    const tables = result.rows.map((row) => row.table_name).sort();
    expect(tables).toEqual(
      [
        'characters',
        'combat_sessions',
        'command_log',
        'dungeon_instances',
        'inventory_items',
        'roaming_enemies',
        'reward_grants',
        'schema_migrations',
        'users',
        'world_events',
        'world_players',
        'worlds',
        'world_creations',
      ].sort(),
    );
  });
});

describe('persistence through the drizzle schema', () => {
  it('round-trips a user, world and explored bitmap', async () => {
    const { db } = await setup();

    const [user] = await db
      .insert(users)
      .values({ authSub: 'sub-1', displayName: 'Hexer' })
      .returning();
    if (!user) throw new Error('пользователь не создан');

    const [world] = await db
      .insert(worlds)
      .values({ ownerId: user.id, seed: 'seed-1', worldgenVersion: '1', radius: 12 })
      .returning();
    if (!world) throw new Error('мир не создан');

    await db.insert(worldPlayers).values({
      worldId: world.id,
      userId: user.id,
      positionQ: 2,
      positionR: -1,
      explored: Buffer.from([0xff, 0x01]),
    });

    const [player] = await db.select().from(worldPlayers);
    if (!player) throw new Error('игрок мира не создан');

    expect(player.positionQ).toBe(2);
    expect(player.positionR).toBe(-1);
    expect(Array.from(player.explored)).toEqual([0xff, 0x01]);
  });

  it('rejects a duplicate commandId inside one world', async () => {
    const { db } = await setup();
    const [user] = await db
      .insert(users)
      .values({ authSub: 'sub-2', displayName: 'Hexer' })
      .returning();
    if (!user) throw new Error('пользователь не создан');
    const [world] = await db
      .insert(worlds)
      .values({ ownerId: user.id, seed: 'seed-2', worldgenVersion: '1', radius: 12 })
      .returning();
    if (!world) throw new Error('мир не создан');

    const commandId = '2b7d4c1e-9a3f-4e8b-b6c2-1d0e5f7a9b3c';
    await db.insert(commandLog).values({
      worldId: world.id,
      userId: user.id,
      commandId,
      commandType: 'move',
    });

    await expect(
      db.insert(commandLog).values({
        worldId: world.id,
        userId: user.id,
        commandId,
        commandType: 'move',
      }),
    ).rejects.toThrow();
  });

  it('grants combat rewards at most once per combat', async () => {
    const { db } = await setup();
    const [user] = await db
      .insert(users)
      .values({ authSub: 'sub-3', displayName: 'Hexer' })
      .returning();
    if (!user) throw new Error('пользователь не создан');
    const [world] = await db
      .insert(worlds)
      .values({ ownerId: user.id, seed: 'seed-3', worldgenVersion: '1', radius: 12 })
      .returning();
    if (!world) throw new Error('мир не создан');
    const [combat] = await db
      .insert(combatSessions)
      .values({ worldId: world.id, userId: user.id, status: 'victory' })
      .returning();
    if (!combat) throw new Error('бой не создан');

    await db.insert(rewardGrants).values({ combatId: combat.id, xp: 10, gold: 5 });

    await expect(
      db.insert(rewardGrants).values({ combatId: combat.id, xp: 10, gold: 5 }),
    ).rejects.toThrow();
  });
});
