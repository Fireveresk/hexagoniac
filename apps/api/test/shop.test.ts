import { randomUUID } from 'node:crypto';

import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

const config = loadConfig({ NODE_ENV: 'test', AUTH_MODE: 'local', LOG_LEVEL: 'silent' });

interface Snapshot {
  worldId: string;
  revision: number;
  character: { gold: number };
  cells: Array<{ eventId?: string; eventKind?: string }>;
}

let app: FastifyInstance;
let token: string;

beforeAll(async () => {
  app = await buildApp({ config, logger: false });
  const login = await app.inject({
    method: 'POST',
    url: '/auth/dev-login',
    payload: { sub: 'shop-tester' },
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
  return response.json().data as Snapshot;
}

async function findWorldWithGold(minGold: number): Promise<Snapshot> {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const world = await createWorld();
    const cell = world.cells.find(
      (item) => item.eventId && (item.eventKind === 'treasure' || item.eventKind === 'chest'),
    );
    if (!cell?.eventId) continue;
    const resolved = await app.inject({
      method: 'POST',
      url: `/worlds/${world.worldId}/events/${encodeURIComponent(cell.eventId)}/resolve`,
      headers: auth(),
      payload: { commandId: randomUUID(), expectedRevision: world.revision },
    });
    if (resolved.statusCode !== 200) continue;
    const snapshot = resolved.json().data.snapshot as Snapshot;
    if (snapshot.character.gold >= minGold) return snapshot;
  }
  throw new Error(`не удалось накопить ${minGold} золота`);
}

function buy(snapshot: Snapshot, itemKey: string, commandId = randomUUID()) {
  return app.inject({
    method: 'POST',
    url: `/worlds/${snapshot.worldId}/shop/buy`,
    headers: auth(),
    payload: {
      commandId,
      expectedRevision: snapshot.revision,
      itemKey,
    },
  });
}

describe('shop', () => {
  it('returns the catalog and rejects a purchase without gold', async () => {
    const world = await createWorld();
    const catalog = await app.inject({
      method: 'GET',
      url: `/worlds/${world.worldId}/shop`,
      headers: auth(),
    });
    expect(catalog.statusCode).toBe(200);
    expect(catalog.json().data.gold).toBe(0);
    expect(catalog.json().data.items.length).toBeGreaterThan(0);

    const response = await buy(world, 'healing-herb');
    expect(response.statusCode).toBe(422);
    expect(response.json().error.message).toMatch(/золот/i);
  });

  it('buys a consumable, spends gold and is idempotent', async () => {
    const snapshot = await findWorldWithGold(15);
    const commandId = randomUUID();
    const response = await buy(snapshot, 'healing-herb', commandId);

    expect(response.statusCode).toBe(200);
    const result = response.json().data as {
      snapshot: Snapshot;
      price: number;
      gold: number;
    };
    expect(result.price).toBe(15);
    expect(result.gold).toBe(snapshot.character.gold - 15);
    expect(result.snapshot.revision).toBe(snapshot.revision + 1);

    const inventory = await app.inject({
      method: 'GET',
      url: `/worlds/${snapshot.worldId}/inventory`,
      headers: auth(),
    });
    expect(
      inventory
        .json()
        .data.items.some(
          (item: { itemKey: string; quantity: number }) =>
            item.itemKey === 'healing-herb' && item.quantity >= 1,
        ),
    ).toBe(true);

    const replay = await buy(snapshot, 'healing-herb', commandId);
    expect(replay.statusCode).toBe(200);
    expect(replay.json().data.gold).toBe(result.gold);
  });
});
