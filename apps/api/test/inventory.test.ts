import { randomUUID } from 'node:crypto';

import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

const config = loadConfig({ NODE_ENV: 'test', AUTH_MODE: 'local', LOG_LEVEL: 'silent' });

interface Snapshot {
  worldId: string;
  revision: number;
  character: { hp: number; maxHp: number };
  cells: Array<{ eventId?: string; eventKind?: string }>;
}

let app: FastifyInstance;
let token: string;

beforeAll(async () => {
  app = await buildApp({ config, logger: false });
  const login = await app.inject({
    method: 'POST',
    url: '/auth/dev-login',
    payload: { sub: 'inventory-tester' },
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

async function findHerbAndBattle(): Promise<{
  world: Snapshot;
  itemKey: string;
  battleCell: { eventId?: string };
}> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const world = await createWorld();
    const chest = world.cells.find((cell) => cell.eventKind === 'chest' && cell.eventId);
    const battleCell = world.cells.find((cell) => cell.eventKind === 'battle' && cell.eventId);
    if (!chest?.eventId || !battleCell?.eventId) continue;
    const resolved = await app.inject({
      method: 'POST',
      url: `/worlds/${world.worldId}/events/${chest.eventId}/resolve`,
      headers: auth(),
      payload: { commandId: randomUUID(), expectedRevision: world.revision },
    });
    if (resolved.statusCode !== 200) continue;
    const reward = resolved.json().data.resolution.rewards as {
      items: Array<{ itemKey: string }>;
    };
    const itemKey = reward.items[0]?.itemKey;
    if (itemKey === 'healing-herb' || itemKey === 'greater-healing-herb') {
      return {
        world: resolved.json().data.snapshot as Snapshot,
        itemKey,
        battleCell,
      };
    }
  }
  throw new Error('не удалось получить healing-herb и бой в одном мире');
}

describe('inventory consumables', () => {
  it('exposes equipment bonuses for the inventory comparison', async () => {
    const world = await createWorld();
    const response = await app.inject({
      method: 'GET',
      url: `/worlds/${world.worldId}/inventory`,
      headers: auth(),
    });
    expect(response.statusCode).toBe(200);
    const bonuses = response.json().data.equipmentBonuses as Record<
      string,
      { attack: number; defense: number; speed: number }
    >;
    expect(bonuses['silver-dagger']).toEqual({ attack: 1, defense: 0, speed: 1 });
    expect(bonuses['tower-shield']).toEqual({ attack: 0, defense: 2, speed: 0 });
  });

  it('heals with a herb after taking damage and consumes it', async () => {
    const { world, itemKey, battleCell } = await findHerbAndBattle();
    if (!battleCell.eventId) throw new Error('нет боя');

    const started = await app.inject({
      method: 'POST',
      url: `/worlds/${world.worldId}/combat/start`,
      headers: auth(),
      payload: {
        commandId: randomUUID(),
        expectedRevision: world.revision,
        eventId: battleCell.eventId,
      },
    });
    expect(started.statusCode).toBe(200);
    let combat = started.json().data.combat as {
      combatId: string;
      status: string;
      revision: number;
    };

    for (let turn = 0; turn < 3 && combat.status === 'actor_turn'; turn += 1) {
      const defended = await app.inject({
        method: 'POST',
        url: `/combat/${combat.combatId}/action`,
        headers: auth(),
        payload: {
          commandId: randomUUID(),
          expectedRevision: combat.revision,
          action: { type: 'defend' },
        },
      });
      if (defended.statusCode !== 200) break;
      combat = defended.json().data.combat as typeof combat;
      if (combat.status !== 'actor_turn') break;
    }

    if (combat.status === 'actor_turn') {
      const retreated = await app.inject({
        method: 'POST',
        url: `/combat/${combat.combatId}/action`,
        headers: auth(),
        payload: {
          commandId: randomUUID(),
          expectedRevision: combat.revision,
          action: { type: 'retreat' },
        },
      });
      expect(retreated.statusCode).toBe(200);
    }

    const damaged = await app.inject({
      method: 'GET',
      url: `/worlds/${world.worldId}`,
      headers: auth(),
    });
    const damagedSnapshot = damaged.json().data as Snapshot;
    expect(damagedSnapshot.character.hp).toBeLessThan(damagedSnapshot.character.maxHp);

    const used = await app.inject({
      method: 'POST',
      url: `/worlds/${world.worldId}/inventory/use`,
      headers: auth(),
      payload: {
        commandId: randomUUID(),
        expectedRevision: damagedSnapshot.revision,
        itemKey,
      },
    });
    expect(used.statusCode).toBe(200);
    const healed = used.json().data as Snapshot;
    expect(healed.character.hp).toBeGreaterThan(damagedSnapshot.character.hp);
    expect(healed.character.hp).toBeLessThanOrEqual(healed.character.maxHp);
  });
});
