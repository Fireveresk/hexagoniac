import { randomUUID } from 'node:crypto';

import { distance } from '@hexrealms/game-domain/hex';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

const config = loadConfig({ NODE_ENV: 'test', AUTH_MODE: 'local', LOG_LEVEL: 'info' });

interface Coord {
  q: number;
  r: number;
}

interface Snapshot {
  worldId: string;
  revision: number;
  position: Coord;
  cells: Array<{ coord: Coord; terrain: string; state: 'explored' | 'visible' }>;
  legalMoves: Coord[];
}

const logs: string[] = [];
let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp({
    config,
    loggerOptions: {
      stream: {
        write(line: string) {
          logs.push(line);
          return true;
        },
      } as unknown as NodeJS.WritableStream,
    },
  });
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

async function move(token: string, world: Snapshot, to: Coord): Promise<Snapshot> {
  const response = await app.inject({
    method: 'POST',
    url: `/worlds/${world.worldId}/move`,
    headers: auth(token),
    payload: { commandId: randomUUID(), expectedRevision: world.revision, to },
  });
  expect(response.statusCode).toBe(200);
  return response.json().data as Snapshot;
}

function assertFog(snapshot: Snapshot, visited: Coord[]): void {
  expect(JSON.stringify(snapshot)).not.toContain('"seed"');

  for (const cell of snapshot.cells) {
    expect(distance(cell.coord, { q: 0, r: 0 })).toBeLessThanOrEqual(12);
    if (cell.state === 'visible') {
      expect(distance(cell.coord, snapshot.position)).toBeLessThanOrEqual(2);
    } else {
      const nearestVisited = Math.min(...visited.map((point) => distance(cell.coord, point)));
      expect(nearestVisited).toBeLessThanOrEqual(2);
    }
  }

  for (const legal of snapshot.legalMoves) {
    expect(distance(legal, snapshot.position)).toBe(1);
  }
}

describe('fog guard', () => {
  it('keeps an explicit route allowlist', () => {
    expect([...app.routeRegistry].sort()).toEqual(
      [
        'GET /auth/jwks',
        'GET /combat/:combatId',
        'GET /health',
        'GET /me',
        'GET /meta',
        'GET /ready',
        'GET /worlds',
        'GET /worlds/:worldId',
        'GET /worlds/:worldId/combat/active',
        'GET /worlds/:worldId/dungeons/active',
        'GET /worlds/:worldId/inventory',
        'GET /worlds/:worldId/quests',
        'GET /worlds/:worldId/shop',
        'POST /auth/dev-login',
        'POST /auth/login',
        'POST /auth/logout',
        'POST /auth/refresh',
        'POST /auth/register',
        'POST /combat/:combatId/action',
        'POST /worlds',
        'POST /worlds/:worldId/combat/start',
        'POST /worlds/:worldId/dungeons/combat/start',
        'POST /worlds/:worldId/dungeons/enter',
        'POST /worlds/:worldId/dungeons/exit',
        'POST /worlds/:worldId/dungeons/loot',
        'POST /worlds/:worldId/dungeons/move',
        'POST /worlds/:worldId/equipment/equip',
        'POST /worlds/:worldId/events/:eventId/resolve',
        'POST /worlds/:worldId/roaming/combat/start',
        'POST /worlds/:worldId/inventory/use',
        'POST /worlds/:worldId/move',
        'POST /worlds/:worldId/shop/buy',
        'POST /worlds/:worldId/quests/:questId/claim',
        'POST /worlds/:worldId/quests/:questId/accept',
      ].sort(),
    );
  });

  it('never returns a cell outside the explored or visible area', async () => {
    const token = await login('fog-guard');
    const created = await createWorld(token);
    const visited: Coord[] = [created.position];
    assertFog(created, visited);

    let current = created;
    for (let step = 0; step < 3; step += 1) {
      const target = current.legalMoves[0];
      if (!target) break;
      current = await move(token, current, target);
      visited.push(current.position);
      assertFog(current, visited);
    }
  });

  it('does not leak seeds or map cells into logs', () => {
    const text = logs.join('');
    expect(text).not.toContain('"seed"');
    expect(text).not.toContain('"cells"');
    expect(text).not.toContain('"explored"');
  });
});
