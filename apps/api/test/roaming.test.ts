import { randomUUID } from 'node:crypto';

import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

interface WorldSnapshot {
  worldId: string;
  revision: number;
  roamingEnemies?: Array<{ id: string; kind: string }>;
}

const config = loadConfig({ NODE_ENV: 'test', AUTH_MODE: 'local', LOG_LEVEL: 'silent' });
let app: FastifyInstance;
let token: string;

beforeAll(async () => {
  app = await buildApp({ config, logger: false });
  const login = await app.inject({
    method: 'POST',
    url: '/auth/dev-login',
    payload: { sub: 'roaming-tester' },
  });
  token = login.json().data.token as string;
});

afterAll(async () => {
  await app.close();
});

function auth() {
  return { authorization: `Bearer ${token}` };
}

async function createWorld(): Promise<WorldSnapshot> {
  const response = await app.inject({
    method: 'POST',
    url: '/worlds',
    headers: auth(),
    payload: { commandId: randomUUID() },
  });
  expect(response.statusCode).toBe(200);
  return response.json().data as WorldSnapshot;
}

describe('roaming enemies', () => {
  it('creates visible roaming enemies and starts their combat', async () => {
    let world: WorldSnapshot | null = null;
    for (let attempt = 0; attempt < 20 && !world; attempt += 1) {
      const candidate = await createWorld();
      if ((candidate.roamingEnemies ?? []).length > 0) world = candidate;
    }
    expect(world).not.toBeNull();
    const enemy = world?.roamingEnemies?.[0];
    if (!enemy) throw new Error('Нет видимого бродячего врага');

    const started = await app.inject({
      method: 'POST',
      url: `/worlds/${world?.worldId}/roaming/combat/start`,
      headers: auth(),
      payload: {
        commandId: randomUUID(),
        expectedRevision: world?.revision,
        enemyId: enemy.id,
      },
    });
    expect(started.statusCode).toBe(200);
    let combat = started.json().data.combat as {
      combatId: string;
      status: string;
      revision: number;
      combatants: Array<{ id: string; side: string; hp: number }>;
    };
    expect(combat.status).toBe('actor_turn');

    let powerUsed = false;
    for (let turn = 0; turn < 20 && combat.status === 'actor_turn'; turn += 1) {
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

    const after = await app.inject({
      method: 'GET',
      url: `/worlds/${world?.worldId}`,
      headers: auth(),
    });
    expect(
      (after.json().data.roamingEnemies as Array<{ id: string }>).some(
        (item) => item.id === enemy.id,
      ),
    ).toBe(false);
  });
});
