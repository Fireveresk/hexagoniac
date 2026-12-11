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
    rooms: Array<{ id: number; kind: string; connections: number[] }>;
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
});
