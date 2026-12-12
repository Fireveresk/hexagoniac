import { randomUUID } from 'node:crypto';

import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

const config = loadConfig({ NODE_ENV: 'test', AUTH_MODE: 'local', LOG_LEVEL: 'silent' });
const EQUIPPABLE = new Set(['iron-sword', 'leather-armor']);

interface Cell {
  eventId?: string;
  eventKind?: string;
}

interface Character {
  revision: number;
  attributes: { attack: number; defense: number; speed: number };
  equipment: string[];
}

interface Snapshot {
  worldId: string;
  revision: number;
  character: Character;
  cells: Cell[];
}

let app: FastifyInstance;
let token: string;

beforeAll(async () => {
  app = await buildApp({ config, logger: false });
  const login = await app.inject({
    method: 'POST',
    url: '/auth/dev-login',
    payload: { sub: 'equipment-tester' },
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

async function findEquippable(): Promise<{
  world: Snapshot;
  snapshot: Snapshot;
  itemKey: string;
}> {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const world = await createWorld();
    const cell = world.cells.find((item) => item.eventKind === 'chest' && item.eventId);
    if (!cell?.eventId) continue;

    const response = await app.inject({
      method: 'POST',
      url: `/worlds/${world.worldId}/events/${encodeURIComponent(cell.eventId)}/resolve`,
      headers: auth(),
      payload: { commandId: randomUUID(), expectedRevision: world.revision },
    });
    if (response.statusCode !== 200) continue;

    const data = response.json().data as {
      snapshot: Snapshot;
      resolution: { rewards: { items: Array<{ itemKey: string }> } };
    };
    const item = data.resolution.rewards.items.find((entry) => EQUIPPABLE.has(entry.itemKey));
    if (item) return { world, snapshot: data.snapshot, itemKey: item.itemKey };
  }
  throw new Error('не удалось получить экипируемый предмет');
}

function equip(world: Snapshot, itemKey: string, revision: number, commandId = randomUUID()) {
  return app.inject({
    method: 'POST',
    url: `/worlds/${world.worldId}/equipment/equip`,
    headers: auth(),
    payload: { commandId, expectedRevision: revision, itemKey },
  });
}

describe('equipment', () => {
  it('equips an owned item and raises the matching attribute', async () => {
    const { world, snapshot, itemKey } = await findEquippable();
    const before = snapshot.character.attributes;
    const response = await equip(world, itemKey, snapshot.revision, randomUUID());

    expect(response.statusCode).toBe(200);
    const equipped = response.json().data as Snapshot;
    expect(equipped.character.equipment).toContain(itemKey);
    const expectedBonus =
      itemKey === 'steel-sword' ||
      itemKey === 'chainmail' ||
      itemKey === 'tower-shield' ||
      itemKey === 'elven-bow' ||
      itemKey === 'silver-dagger'
        ? itemKey === 'elven-bow'
          ? 3
          : 2
        : 1;
    expect(equipped.character.attributes.attack + equipped.character.attributes.defense).toBe(
      before.attack + before.defense + expectedBonus,
    );
    expect(equipped.revision).toBe(snapshot.revision + 1);
  });

  it('rejects re-equipping the same item and a stale revision', async () => {
    const { world, snapshot, itemKey } = await findEquippable();
    const first = await equip(world, itemKey, snapshot.revision);
    const equipped = first.json().data as Snapshot;

    const repeat = await equip(world, itemKey, equipped.revision);
    expect(repeat.statusCode).toBe(422);

    const stale = await equip(world, itemKey, snapshot.revision, randomUUID());
    expect(stale.statusCode).toBe(409);
  });

  it('rejects an item that is not in the inventory', async () => {
    const world = await createWorld();
    const response = await equip(world, 'iron-sword', world.revision);
    expect(response.statusCode).toBe(422);
  });

  it('rejects a foreign world', async () => {
    const other = await app.inject({
      method: 'POST',
      url: '/auth/dev-login',
      payload: { sub: 'equipment-other' },
    });
    const otherToken = other.json().data.token as string;
    const world = await createWorld();
    const response = await app.inject({
      method: 'POST',
      url: `/worlds/${world.worldId}/equipment/equip`,
      headers: { authorization: `Bearer ${otherToken}` },
      payload: { commandId: randomUUID(), expectedRevision: world.revision, itemKey: 'iron-sword' },
    });
    expect(response.statusCode).toBe(404);
  });
});
