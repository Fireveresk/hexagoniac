import { randomUUID } from 'node:crypto';

import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

const config = loadConfig({ NODE_ENV: 'test', AUTH_MODE: 'local', LOG_LEVEL: 'silent' });

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp({ config, logger: false });
});

afterAll(async () => {
  await app.close();
});

function auth(token: string) {
  return { authorization: `Bearer ${token}` };
}

async function login(sub: string): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/auth/dev-login',
    payload: { sub },
  });
  return response.json().data.token as string;
}

async function createWorld(token: string) {
  const response = await app.inject({
    method: 'POST',
    url: '/worlds',
    headers: auth(token),
    payload: { commandId: randomUUID() },
  });
  expect(response.statusCode).toBe(200);
  return response.json().data;
}

describe('worlds API', () => {
  it('creates a seeded world with fog projection and legal moves', async () => {
    const token = await login('world-user-1');
    const snapshot = await createWorld(token);

    expect(snapshot.revision).toBe(0);
    expect(snapshot.position).toEqual({ q: 0, r: 0 });
    expect(snapshot.extent).toEqual({ radius: 12 });
    expect(snapshot.cells).toHaveLength(19);
    expect(snapshot.legalMoves.length).toBeGreaterThan(0);
    expect(snapshot.character).toMatchObject({ name: 'Wanderer', level: 1 });

    const raw = JSON.stringify(snapshot);
    expect(raw).not.toContain('seed');
  });

  it('lists worlds without exposing the seed', async () => {
    const token = await login('world-user-2');
    const created = await createWorld(token);

    const response = await app.inject({ method: 'GET', url: '/worlds', headers: auth(token) });
    expect(response.statusCode).toBe(200);
    const body = response.json().data as { worlds: Array<Record<string, unknown>> };
    expect(body.worlds).toHaveLength(1);
    expect(body.worlds[0]).toMatchObject({ worldId: created.worldId, radius: 12, revision: 0 });
    expect(JSON.stringify(body)).not.toContain('seed');
  });

  it('moves to a legal neighbour and increments the revision', async () => {
    const token = await login('world-user-3');
    const snapshot = await createWorld(token);
    const target = snapshot.legalMoves[0] as { q: number; r: number };

    const response = await app.inject({
      method: 'POST',
      url: `/worlds/${snapshot.worldId}/move`,
      headers: auth(token),
      payload: { commandId: randomUUID(), expectedRevision: 0, to: target },
    });

    expect(response.statusCode).toBe(200);
    const moved = response.json().data;
    expect(moved.revision).toBe(1);
    expect(moved.position).toEqual(target);
    expect(moved.cells.length).toBeGreaterThanOrEqual(19);
  });

  it('rejects a move that is not in legalMoves', async () => {
    const token = await login('world-user-4');
    const snapshot = await createWorld(token);

    const response = await app.inject({
      method: 'POST',
      url: `/worlds/${snapshot.worldId}/move`,
      headers: auth(token),
      payload: { commandId: randomUUID(), expectedRevision: 0, to: { q: 6, r: 0 } },
    });

    expect(response.statusCode).toBe(422);
    expect(response.json().error.code).toBe('VALIDATION_FAILED');
  });

  it('rejects a stale revision', async () => {
    const token = await login('world-user-5');
    const snapshot = await createWorld(token);
    const target = snapshot.legalMoves[0] as { q: number; r: number };

    const response = await app.inject({
      method: 'POST',
      url: `/worlds/${snapshot.worldId}/move`,
      headers: auth(token),
      payload: {
        commandId: randomUUID(),
        expectedRevision: 999,
        to: target,
      },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('REVISION_CONFLICT');
  });

  it('replays the same commandId without moving twice', async () => {
    const token = await login('world-user-6');
    const snapshot = await createWorld(token);
    const first = {
      commandId: randomUUID(),
      expectedRevision: 0,
      to: snapshot.legalMoves[0],
    };

    const one = await app.inject({
      method: 'POST',
      url: `/worlds/${snapshot.worldId}/move`,
      headers: auth(token),
      payload: first,
    });
    const two = await app.inject({
      method: 'POST',
      url: `/worlds/${snapshot.worldId}/move`,
      headers: auth(token),
      payload: first,
    });

    expect(one.statusCode).toBe(200);
    expect(two.statusCode).toBe(200);
    expect(two.json().data.revision).toBe(one.json().data.revision);
    expect(two.json().data.position).toEqual(one.json().data.position);
  });

  it('keeps unknown cells out of the snapshot', async () => {
    const token = await login('world-user-7');
    const snapshot = await createWorld(token);

    const coords = new Set(
      (snapshot.cells as Array<{ coord: { q: number; r: number } }>).map(
        (cell) => `${cell.coord.q},${cell.coord.r}`,
      ),
    );
    expect(coords.has('6,0')).toBe(false);
    expect(coords.has('0,6')).toBe(false);
    expect(coords.has('0,0')).toBe(true);
  });

  it('exposes events only on known cells and with stable ids', async () => {
    const token = await login('world-user-events');
    const snapshot = await createWorld(token);
    const cells = snapshot.cells as Array<{
      coord: { q: number; r: number };
      eventId?: string;
    }>;

    for (const cell of cells) {
      if (!cell.eventId) continue;
      expect(cell.eventId).toBe(`event:${cell.coord.q},${cell.coord.r}`);
    }

    const center = cells.find((cell) => cell.coord.q === 0 && cell.coord.r === 0);
    expect(center?.eventId).toBeUndefined();
  });

  it('does not expose a foreign world', async () => {
    const owner = await login('world-owner');
    const stranger = await login('world-stranger');
    const snapshot = await createWorld(owner);

    const response = await app.inject({
      method: 'GET',
      url: `/worlds/${snapshot.worldId}`,
      headers: auth(stranger),
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('NOT_FOUND');
  });
});
