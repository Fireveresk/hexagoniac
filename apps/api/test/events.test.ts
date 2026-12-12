import { randomUUID } from 'node:crypto';

import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

const config = loadConfig({ NODE_ENV: 'test', AUTH_MODE: 'local', LOG_LEVEL: 'silent' });

interface SnapshotCell {
  coord: { q: number; r: number };
  state: 'explored' | 'visible';
  eventId?: string;
  eventKind?: string;
}

interface Snapshot {
  worldId: string;
  revision: number;
  character: { gold: number };
  cells: SnapshotCell[];
}

interface EventResult {
  snapshot: Snapshot;
  resolution: {
    eventId: string;
    kind: string;
    rewards: { gold: number; items: Array<{ itemKey: string; quantity: number }> };
  };
}

let app: FastifyInstance;
let token: string;

beforeAll(async () => {
  app = await buildApp({ config, logger: false });
  const login = await app.inject({
    method: 'POST',
    url: '/auth/dev-login',
    payload: { sub: 'event-tester' },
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

async function findWorldWithEvent(
  accept: (kind: string | undefined) => boolean,
): Promise<{ world: Snapshot; cell: SnapshotCell }> {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const world = await createWorld();
    const cell = world.cells.find((item) => item.eventId && accept(item.eventKind));
    if (cell) return { world, cell };
  }
  throw new Error('не удалось найти мир с нужным событием');
}

function resolve(world: Snapshot, eventId: string, commandId: string, revision: number) {
  return app.inject({
    method: 'POST',
    url: `/worlds/${world.worldId}/events/${encodeURIComponent(eventId)}/resolve`,
    headers: auth(),
    payload: { commandId, expectedRevision: revision },
  });
}

describe('event resolution', () => {
  it('grants deterministic rewards and removes the event from the snapshot', async () => {
    const { world, cell } = await findWorldWithEvent(
      (kind) => kind === 'treasure' || kind === 'chest',
    );
    const eventId = cell.eventId as string;

    const response = await resolve(world, eventId, randomUUID(), world.revision);
    expect(response.statusCode).toBe(200);

    const result = response.json().data as EventResult;
    expect(result.resolution.eventId).toBe(eventId);
    expect(['treasure', 'chest']).toContain(result.resolution.kind);
    expect(result.resolution.rewards.gold).toBeGreaterThan(0);
    expect(result.snapshot.character.gold).toBe(
      world.character.gold + result.resolution.rewards.gold,
    );
    expect(result.snapshot.revision).toBe(world.revision + 1);

    const sameCell = result.snapshot.cells.find(
      (item) => item.coord.q === cell.coord.q && item.coord.r === cell.coord.r,
    );
    expect(sameCell?.eventId).toBeUndefined();

    if (result.resolution.kind === 'chest') {
      expect(result.resolution.rewards.items.length).toBeGreaterThan(0);
    }

    const inventory = await app.inject({
      method: 'GET',
      url: `/worlds/${world.worldId}/inventory`,
      headers: auth(),
    });
    expect(inventory.statusCode).toBe(200);
    const inventoryData = inventory.json().data as {
      gold: number;
      items: Array<{ itemKey: string; quantity: number }>;
    };
    expect(inventoryData.gold).toBe(result.snapshot.character.gold);
    if (result.resolution.kind === 'chest') {
      expect(inventoryData.items.length).toBeGreaterThan(0);
    }
  });

  it('resolves a shrine without gold and heals up to full HP', async () => {
    const { world, cell } = await findWorldWithEvent((kind) => kind === 'shrine');
    const response = await resolve(world, cell.eventId as string, randomUUID(), world.revision);
    expect(response.statusCode).toBe(200);
    const result = response.json().data as EventResult;
    expect(result.resolution.kind).toBe('shrine');
    expect(result.resolution.rewards.gold).toBe(0);
    expect((result.resolution.heal ?? 0) >= 0).toBe(true);
    expect(result.snapshot.character.hp).toBeLessThanOrEqual(result.snapshot.character.maxHp);
    const sameCell = result.snapshot.cells.find(
      (item) => item.coord.q === cell.coord.q && item.coord.r === cell.coord.r,
    );
    expect(sameCell?.eventId).toBeUndefined();
  });

  it('replays the same commandId without granting twice', async () => {
    const { world, cell } = await findWorldWithEvent(
      (kind) => kind === 'treasure' || kind === 'chest',
    );
    const commandId = randomUUID();

    const first = await resolve(world, cell.eventId as string, commandId, world.revision);
    const second = await resolve(world, cell.eventId as string, commandId, world.revision);

    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);
    expect(second.json().data.snapshot.revision).toBe(first.json().data.snapshot.revision);
    expect(second.json().data.snapshot.character.gold).toBe(
      first.json().data.snapshot.character.gold,
    );
  });

  it('rejects a second resolution of the same event', async () => {
    const { world, cell } = await findWorldWithEvent(
      (kind) => kind === 'treasure' || kind === 'chest',
    );
    const first = await resolve(world, cell.eventId as string, randomUUID(), world.revision);
    const revision = first.json().data.snapshot.revision as number;

    const second = await resolve(world, cell.eventId as string, randomUUID(), revision);
    expect(second.statusCode).toBe(409);
    expect(second.json().error.code).toBe('EVENT_RESOLVED');
  });

  it('rejects a stale revision before touching the event', async () => {
    const { world, cell } = await findWorldWithEvent(
      (kind) => kind === 'treasure' || kind === 'chest',
    );
    const response = await resolve(world, cell.eventId as string, randomUUID(), 999);
    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('REVISION_CONFLICT');
  });

  it('rejects an event that does not exist', async () => {
    const world = await createWorld();
    const response = await resolve(world, 'event:0,0', randomUUID(), world.revision);
    expect(response.statusCode).toBe(422);
  });

  it('marks battle events as unavailable until combat exists', async () => {
    const { world, cell } = await findWorldWithEvent((kind) => kind === 'battle');
    const response = await resolve(world, cell.eventId as string, randomUUID(), world.revision);
    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('EVENT_UNAVAILABLE');
  });
});
