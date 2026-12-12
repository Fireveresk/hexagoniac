import { randomUUID } from 'node:crypto';

import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

const config = loadConfig({ NODE_ENV: 'test', AUTH_MODE: 'local', LOG_LEVEL: 'silent' });

interface SnapshotCell {
  coord: { q: number; r: number };
  eventId?: string;
  eventKind?: string;
}

interface Snapshot {
  worldId: string;
  revision: number;
  position: { q: number; r: number };
  cells: SnapshotCell[];
}

interface DungeonResult {
  snapshot: Snapshot;
  dungeon: {
    dungeonId: string;
    active: boolean;
    currentRoomId: number;
    rooms: Array<{
      id: number;
      kind: string;
      connections: number[];
      monsters: number;
      cleared: boolean;
      chestLooted: boolean;
    }>;
    entrance: { q: number; r: number };
  };
}

let app: FastifyInstance;
let token: string;

beforeAll(async () => {
  app = await buildApp({ config, logger: false });
  const login = await app.inject({
    method: 'POST',
    url: '/auth/dev-login',
    payload: { sub: 'dungeon-tester' },
  });
  token = login.json().data.token as string;
});

afterAll(async () => {
  await app.close();
});

function auth() {
  return { authorization: `Bearer ${token}` };
}

async function createWorld(): Promise<Snapshot> {
  const response = await app.inject({
    method: 'POST',
    url: '/worlds',
    headers: auth(),
    payload: { commandId: randomUUID() },
  });
  expect(response.statusCode).toBe(200);
  return response.json().data as Snapshot;
}

async function findDungeonWorld(): Promise<{ world: Snapshot; eventId: string }> {
  // События распределены вероятностно: 100 миров делают тест устойчивым на CI.
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const world = await createWorld();
    const cell = world.cells.find((item) => item.eventKind === 'dungeon_entrance' && item.eventId);
    if (cell?.eventId) return { world, eventId: cell.eventId };
  }
  throw new Error('не удалось найти мир со входом в подземелье');
}

function enter(world: Snapshot, eventId: string, commandId = randomUUID()) {
  return app.inject({
    method: 'POST',
    url: `/worlds/${world.worldId}/dungeons/enter`,
    headers: auth(),
    payload: { commandId, expectedRevision: world.revision, eventId },
  });
}

function exit(world: Snapshot, commandId = randomUUID()) {
  return app.inject({
    method: 'POST',
    url: `/worlds/${world.worldId}/dungeons/exit`,
    headers: auth(),
    payload: { commandId, expectedRevision: world.revision },
  });
}

function pathTo(
  rooms: Array<{ id: number; connections: number[] }>,
  from: number,
  to: number,
): number[] {
  const queue: Array<{ id: number; path: number[] }> = [{ id: from, path: [] }];
  const visited = new Set<number>([from]);
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) break;
    if (current.id === to) return current.path;
    for (const next of rooms[current.id]?.connections ?? []) {
      if (visited.has(next)) continue;
      visited.add(next);
      queue.push({ id: next, path: [...current.path, next] });
    }
  }
  throw new Error(`нет пути ${from} -> ${to}`);
}

function move(snapshot: Snapshot, roomId: number) {
  return app.inject({
    method: 'POST',
    url: `/worlds/${snapshot.worldId}/dungeons/move`,
    headers: auth(),
    payload: {
      commandId: randomUUID(),
      expectedRevision: snapshot.revision,
      roomId,
    },
  });
}

describe('dungeon lifecycle', () => {
  it('enters a dungeon and returns a generated layout', async () => {
    const { world, eventId } = await findDungeonWorld();
    const response = await enter(world, eventId);

    expect(response.statusCode).toBe(200);
    const result = response.json().data as DungeonResult;
    expect(result.dungeon.active).toBe(true);
    expect(result.dungeon.currentRoomId).toBe(0);
    expect(result.dungeon.rooms.length).toBeGreaterThanOrEqual(6);
    expect(result.dungeon.rooms[0]?.kind).toBe('entrance');
    expect(result.dungeon.rooms.at(-1)?.kind).toBe('boss');
    expect(result.snapshot.revision).toBe(world.revision + 1);
  });

  it('does not create a second instance on repeated enter', async () => {
    const { world, eventId } = await findDungeonWorld();
    const first = await enter(world, eventId);
    const firstData = first.json().data as DungeonResult;

    const second = await enter(
      { ...world, revision: firstData.snapshot.revision },
      eventId,
      randomUUID(),
    );
    const secondData = second.json().data as DungeonResult;

    expect(second.statusCode).toBe(200);
    expect(secondData.dungeon.dungeonId).toBe(firstData.dungeon.dungeonId);
    expect(secondData.snapshot.revision).toBe(firstData.snapshot.revision);
  });

  it('exits to the entrance cell and deactivates the instance', async () => {
    const { world, eventId } = await findDungeonWorld();
    const entered = await enter(world, eventId);
    const enteredData = entered.json().data as DungeonResult;

    const response = await exit({ ...world, revision: enteredData.snapshot.revision });
    expect(response.statusCode).toBe(200);

    const result = response.json().data as DungeonResult;
    expect(result.dungeon.active).toBe(false);
    expect(result.snapshot.position).toEqual(result.dungeon.entrance);
  });

  it('reuses the same instance after exit and re-enter', async () => {
    const { world, eventId } = await findDungeonWorld();
    const entered = await enter(world, eventId);
    const first = entered.json().data as DungeonResult;

    const exited = await exit({ ...world, revision: first.snapshot.revision });
    const afterExit = exited.json().data as DungeonResult;
    expect(afterExit.dungeon.active).toBe(false);

    const reentered = await enter({ ...world, revision: afterExit.snapshot.revision }, eventId);
    const second = reentered.json().data as DungeonResult;

    expect(reentered.statusCode).toBe(200);
    expect(second.dungeon.dungeonId).toBe(first.dungeon.dungeonId);
    expect(second.dungeon.active).toBe(true);
  });

  it('reports the active dungeon and clears it after exit', async () => {
    const { world, eventId } = await findDungeonWorld();
    const entered = await enter(world, eventId);
    const enteredData = entered.json().data as DungeonResult;

    const active = await app.inject({
      method: 'GET',
      url: `/worlds/${world.worldId}/dungeons/active`,
      headers: auth(),
    });
    expect(active.statusCode).toBe(200);
    expect(active.json().data.dungeon.dungeonId).toBe(enteredData.dungeon.dungeonId);

    const exited = await exit({ ...world, revision: enteredData.snapshot.revision });
    const afterExit = exited.json().data as DungeonResult;

    const cleared = await app.inject({
      method: 'GET',
      url: `/worlds/${world.worldId}/dungeons/active`,
      headers: auth(),
    });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json().data.dungeon).toBeNull();
    expect(afterExit.dungeon.active).toBe(false);
  });

  it('rejects exit when no dungeon is active', async () => {
    const world = await createWorld();
    const response = await exit(world);
    expect(response.statusCode).toBe(404);
  });

  it('rejects entering a cell that is not a dungeon entrance', async () => {
    const world = await createWorld();
    const response = await enter(world, 'event:0,0');
    expect(response.statusCode).toBe(422);
  });

  it('moves only through connected rooms', async () => {
    const { world, eventId } = await findDungeonWorld();
    const entered = await enter(world, eventId);
    const data = entered.json().data as DungeonResult;
    const target = data.dungeon.rooms[0]?.connections[0];
    if (target === undefined) throw new Error('нет соединений');

    const moved = await app.inject({
      method: 'POST',
      url: `/worlds/${world.worldId}/dungeons/move`,
      headers: auth(),
      payload: {
        commandId: randomUUID(),
        expectedRevision: data.snapshot.revision,
        roomId: target,
      },
    });
    expect(moved.statusCode).toBe(200);
    const movedData = moved.json().data as DungeonResult;
    expect(movedData.dungeon.currentRoomId).toBe(target);
    expect(movedData.snapshot.revision).toBe(data.snapshot.revision + 1);

    const blockedExit = await app.inject({
      method: 'POST',
      url: `/worlds/${world.worldId}/dungeons/exit`,
      headers: auth(),
      payload: {
        commandId: randomUUID(),
        expectedRevision: movedData.snapshot.revision,
      },
    });
    expect(blockedExit.statusCode).toBe(422);
  });

  it('loots a chest room once and adds the item to inventory', async () => {
    const { world, eventId } = await findDungeonWorld();
    const entered = (await enter(world, eventId)).json().data as DungeonResult;
    const chest = entered.dungeon.rooms.find((room) => room.kind === 'chest');
    if (!chest) throw new Error('нет комнаты с сундуком');

    let snapshot = entered.snapshot;
    let dungeon = entered.dungeon;
    for (const roomId of pathTo(dungeon.rooms, 0, chest.id)) {
      const moved = await move(snapshot, roomId);
      expect(moved.statusCode).toBe(200);
      const data = moved.json().data as DungeonResult;
      snapshot = data.snapshot;
      dungeon = data.dungeon;
    }

    const looted = await app.inject({
      method: 'POST',
      url: `/worlds/${world.worldId}/dungeons/loot`,
      headers: auth(),
      payload: {
        commandId: randomUUID(),
        expectedRevision: snapshot.revision,
        roomId: chest.id,
      },
    });
    expect(looted.statusCode).toBe(200);
    const lootData = looted.json().data as DungeonResult & {
      reward: { gold: number; items: Array<{ itemKey: string }> };
    };
    expect(lootData.reward.gold).toBeGreaterThan(0);
    expect(lootData.reward.items).toHaveLength(1);
    expect(lootData.dungeon.rooms.find((room) => room.id === chest.id)?.chestLooted).toBe(true);

    const again = await app.inject({
      method: 'POST',
      url: `/worlds/${world.worldId}/dungeons/loot`,
      headers: auth(),
      payload: {
        commandId: randomUUID(),
        expectedRevision: lootData.snapshot.revision,
        roomId: chest.id,
      },
    });
    expect(again.statusCode).toBe(422);
  });

  it('clears a monster room after dungeon combat', async () => {
    const { world, eventId } = await findDungeonWorld();
    const entered = (await enter(world, eventId)).json().data as DungeonResult;
    const room = entered.dungeon.rooms.find((item) => item.monsters > 0 && !item.cleared);
    if (!room) throw new Error('нет комнаты с монстрами');

    let snapshot = entered.snapshot;
    let dungeon = entered.dungeon;
    for (const roomId of pathTo(dungeon.rooms, 0, room.id)) {
      const moved = await move(snapshot, roomId);
      const data = moved.json().data as DungeonResult;
      snapshot = data.snapshot;
      dungeon = data.dungeon;
    }

    const started = await app.inject({
      method: 'POST',
      url: `/worlds/${world.worldId}/dungeons/combat/start`,
      headers: auth(),
      payload: {
        commandId: randomUUID(),
        expectedRevision: snapshot.revision,
        roomId: room.id,
      },
    });
    expect(started.statusCode).toBe(200);
    const combat = started.json().data.combat as {
      combatId: string;
      status: string;
      revision: number;
      combatants: Array<{ id: string; side: string; hp: number }>;
    };
    let current = combat;
    for (let turn = 0; turn < 30 && current.status === 'actor_turn'; turn += 1) {
      const target = current.combatants.find((item) => item.side === 'enemy' && item.hp > 0);
      if (!target) break;
      const action = await app.inject({
        method: 'POST',
        url: `/combat/${current.combatId}/action`,
        headers: auth(),
        payload: {
          commandId: randomUUID(),
          expectedRevision: current.revision,
          action: { type: 'attack', targetId: target.id },
        },
      });
      expect(action.statusCode).toBe(200);
      current = action.json().data.combat as typeof current;
    }
    expect(['victory', 'defeat']).toContain(current.status);

    const active = await app.inject({
      method: 'GET',
      url: `/worlds/${world.worldId}/dungeons/active`,
      headers: auth(),
    });
    const activeDungeon = active.json().data.dungeon as DungeonResult['dungeon'];
    if (current.status === 'victory') {
      expect(activeDungeon.rooms.find((item) => item.id === room.id)?.cleared).toBe(true);
    }
  });

  it('completes the dungeon after the boss and allows exit from the boss room', async () => {
    const { world, eventId } = await findDungeonWorld();
    const entered = (await enter(world, eventId)).json().data as DungeonResult;
    const boss = entered.dungeon.rooms.at(-1);
    if (!boss) throw new Error('нет босса');

    let snapshot = entered.snapshot;
    let dungeon = entered.dungeon;
    for (const roomId of pathTo(dungeon.rooms, 0, boss.id)) {
      const moved = await move(snapshot, roomId);
      const data = moved.json().data as DungeonResult;
      snapshot = data.snapshot;
      dungeon = data.dungeon;
    }

    const started = await app.inject({
      method: 'POST',
      url: `/worlds/${world.worldId}/dungeons/combat/start`,
      headers: auth(),
      payload: {
        commandId: randomUUID(),
        expectedRevision: snapshot.revision,
        roomId: boss.id,
      },
    });
    expect(started.statusCode).toBe(200);
    let combat = started.json().data.combat as {
      combatId: string;
      status: string;
      revision: number;
      combatants: Array<{ id: string; side: string; hp: number }>;
    };
    let powerUsed = false;
    for (let turn = 0; turn < 30 && combat.status === 'actor_turn'; turn += 1) {
      const target = combat.combatants.find((item) => item.side === 'enemy' && item.hp > 0);
      if (!target) break;
      const action = await app.inject({
        method: 'POST',
        url: `/combat/${combat.combatId}/action`,
        headers: auth(),
        payload: {
          commandId: randomUUID(),
          expectedRevision: combat.revision,
          action: powerUsed
            ? { type: 'attack', targetId: target.id }
            : { type: 'power_strike', targetId: target.id },
        },
      });
      powerUsed = true;
      expect(action.statusCode).toBe(200);
      combat = action.json().data.combat as typeof combat;
    }
    expect(combat.status).toBe('victory');

    const active = await app.inject({
      method: 'GET',
      url: `/worlds/${world.worldId}/dungeons/active`,
      headers: auth(),
    });
    const activeDungeon = active.json().data.dungeon as DungeonResult['dungeon'] & {
      completed: boolean;
    };
    expect(activeDungeon.completed).toBe(true);

    const exited = await app.inject({
      method: 'POST',
      url: `/worlds/${world.worldId}/dungeons/exit`,
      headers: auth(),
      payload: {
        commandId: randomUUID(),
        expectedRevision: (
          await app.inject({
            method: 'GET',
            url: `/worlds/${world.worldId}`,
            headers: auth(),
          })
        ).json().data.revision,
      },
    });
    expect(exited.statusCode).toBe(200);
  });
});
