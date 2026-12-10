import { randomUUID } from 'node:crypto';

import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

const config = loadConfig({ NODE_ENV: 'test', AUTH_MODE: 'local', LOG_LEVEL: 'silent' });

interface Cell {
  eventId?: string;
  eventKind?: string;
}

interface Snapshot {
  worldId: string;
  revision: number;
  cells: Cell[];
}

let app: FastifyInstance;
let tokenA: string;
let tokenB: string;

beforeAll(async () => {
  app = await buildApp({ config, logger: false });
  const a = await app.inject({
    method: 'POST',
    url: '/auth/dev-login',
    payload: { sub: 'security-a' },
  });
  tokenA = a.json().data.token as string;
  const b = await app.inject({
    method: 'POST',
    url: '/auth/dev-login',
    payload: { sub: 'security-b' },
  });
  tokenB = b.json().data.token as string;
});

afterAll(async () => {
  await app.close();
});

function auth(token: string) {
  return { authorization: `Bearer ${token}` };
}

async function createWorld(token: string): Promise<Snapshot> {
  const response = await app.inject({
    method: 'POST',
    url: '/worlds',
    headers: auth(token),
    payload: { commandId: randomUUID() },
  });
  expect(response.statusCode).toBe(200);
  return response.json().data as Snapshot;
}

describe('authz matrix', () => {
  it('does not expose another user world through any world-scoped route', async () => {
    const world = await createWorld(tokenA);
    const commandId = randomUUID();

    const worldRead = await app.inject({
      method: 'GET',
      url: `/worlds/${world.worldId}`,
      headers: auth(tokenB),
    });
    expect(worldRead.statusCode).toBe(404);

    const move = await app.inject({
      method: 'POST',
      url: `/worlds/${world.worldId}/move`,
      headers: auth(tokenB),
      payload: { commandId, expectedRevision: world.revision, to: { q: 1, r: 0 } },
    });
    expect(move.statusCode).toBe(404);

    const resolve = await app.inject({
      method: 'POST',
      url: `/worlds/${world.worldId}/events/event:1,0/resolve`,
      headers: auth(tokenB),
      payload: { commandId, expectedRevision: world.revision },
    });
    expect(resolve.statusCode).toBe(404);

    const dungeonEnter = await app.inject({
      method: 'POST',
      url: `/worlds/${world.worldId}/dungeons/enter`,
      headers: auth(tokenB),
      payload: { commandId, expectedRevision: world.revision, eventId: 'event:1,0' },
    });
    expect(dungeonEnter.statusCode).toBe(404);

    const dungeonExit = await app.inject({
      method: 'POST',
      url: `/worlds/${world.worldId}/dungeons/exit`,
      headers: auth(tokenB),
      payload: { commandId, expectedRevision: world.revision },
    });
    expect(dungeonExit.statusCode).toBe(404);

    const activeDungeon = await app.inject({
      method: 'GET',
      url: `/worlds/${world.worldId}/dungeons/active`,
      headers: auth(tokenB),
    });
    expect(activeDungeon.statusCode).toBe(404);

    const inventory = await app.inject({
      method: 'GET',
      url: `/worlds/${world.worldId}/inventory`,
      headers: auth(tokenB),
    });
    expect(inventory.statusCode).toBe(404);

    const equip = await app.inject({
      method: 'POST',
      url: `/worlds/${world.worldId}/equipment/equip`,
      headers: auth(tokenB),
      payload: { commandId, expectedRevision: world.revision, itemKey: 'iron-sword' },
    });
    expect(equip.statusCode).toBe(404);

    const list = await app.inject({
      method: 'GET',
      url: '/worlds',
      headers: auth(tokenB),
    });
    const ids = (list.json().data as { worlds: Array<{ worldId: string }> }).worlds.map(
      (item) => item.worldId,
    );
    expect(ids).not.toContain(world.worldId);
  });

  it('hides and protects combat sessions of another user', async () => {
    let world: Snapshot | null = null;
    let eventId: string | null = null;
    for (let attempt = 0; attempt < 30 && !eventId; attempt += 1) {
      world = await createWorld(tokenA);
      const cell = world.cells.find((item) => item.eventKind === 'battle' && item.eventId);
      if (cell?.eventId) eventId = cell.eventId;
    }
    expect(world).not.toBeNull();
    expect(eventId).not.toBeNull();
    if (!world || !eventId) return;

    const started = await app.inject({
      method: 'POST',
      url: `/worlds/${world.worldId}/combat/start`,
      headers: auth(tokenA),
      payload: { commandId: randomUUID(), expectedRevision: world.revision, eventId },
    });
    expect(started.statusCode).toBe(200);
    const combatId = started.json().data.combat.combatId as string;

    const read = await app.inject({
      method: 'GET',
      url: `/combat/${combatId}`,
      headers: auth(tokenB),
    });
    expect(read.statusCode).toBe(404);

    const action = await app.inject({
      method: 'POST',
      url: `/combat/${combatId}/action`,
      headers: auth(tokenB),
      payload: {
        commandId: randomUUID(),
        expectedRevision: 0,
        action: { type: 'defend' },
      },
    });
    expect(action.statusCode).toBe(404);
  });
});

describe('input limits and fuzz', () => {
  it('rejects a body above the configured limit', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/worlds',
      headers: { ...auth(tokenA), 'content-type': 'application/json' },
      payload: JSON.stringify({ commandId: randomUUID(), padding: 'x'.repeat(300_000) }),
    });
    expect(response.statusCode).toBe(413);
  });

  it('rejects malformed JSON and unknown fields', async () => {
    const malformed = await app.inject({
      method: 'POST',
      url: '/worlds',
      headers: { ...auth(tokenA), 'content-type': 'application/json' },
      payload: '{"commandId":',
    });
    expect(malformed.statusCode).toBe(400);

    const unknown = await app.inject({
      method: 'POST',
      url: '/worlds',
      headers: auth(tokenA),
      payload: { commandId: randomUUID(), seed: 'leak' },
    });
    expect(unknown.statusCode).toBe(422);
  });

  it('rejects malformed identifiers without touching data', async () => {
    for (const url of [
      '/worlds/not-a-uuid',
      '/combat/not-a-uuid',
      '/worlds/not-a-uuid/inventory',
    ]) {
      const response = await app.inject({ method: 'GET', url, headers: auth(tokenA) });
      expect([404, 422]).toContain(response.statusCode);
    }
  });
});
