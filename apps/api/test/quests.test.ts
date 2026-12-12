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
    payload: { sub: 'quest-tester' },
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

async function findBattleWorld(): Promise<{ world: Snapshot; eventId: string }> {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const world = await createWorld();
    const cell = world.cells.find((item) => item.eventKind === 'battle' && item.eventId);
    if (cell?.eventId) return { world, eventId: cell.eventId };
  }
  throw new Error('не удалось найти бой');
}

describe('quests', () => {
  it('lists active quests and rejects an incomplete claim', async () => {
    const world = await createWorld();
    const response = await app.inject({
      method: 'GET',
      url: `/worlds/${world.worldId}/quests`,
      headers: auth(),
    });
    expect(response.statusCode).toBe(200);
    const quests = response.json().data.quests as Array<{ id: string; status: string }>;
    expect(quests).toHaveLength(4);
    expect(quests.filter((quest) => quest.status === 'active')).toHaveLength(3);
    expect(quests.find((quest) => quest.id === 'elder_hunt')?.status).toBe('available');

    const claim = await app.inject({
      method: 'POST',
      url: `/worlds/${world.worldId}/quests/first_blood/claim`,
      headers: auth(),
      payload: { commandId: randomUUID(), expectedRevision: world.revision },
    });
    expect(claim.statusCode).toBe(422);
  });

  it('advances first blood after a victory and claims it once', async () => {
    const { world, eventId } = await findBattleWorld();
    const started = await app.inject({
      method: 'POST',
      url: `/worlds/${world.worldId}/combat/start`,
      headers: auth(),
      payload: { commandId: randomUUID(), expectedRevision: world.revision, eventId },
    });
    expect(started.statusCode).toBe(200);
    let combat = started.json().data.combat as {
      combatId: string;
      status: string;
      revision: number;
      combatants: Array<{ id: string; side: string; hp: number }>;
    };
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

    const list = await app.inject({
      method: 'GET',
      url: `/worlds/${world.worldId}/quests`,
      headers: auth(),
    });
    const first = (
      list.json().data.quests as Array<{ id: string; status: string; progress: number }>
    ).find((quest) => quest.id === 'first_blood');
    expect(first?.status).toBe('completed');
    expect(first?.progress).toBe(1);

    const current = await app.inject({
      method: 'GET',
      url: `/worlds/${world.worldId}`,
      headers: auth(),
    });
    const snapshot = current.json().data as Snapshot;
    const commandId = randomUUID();
    const claim = await app.inject({
      method: 'POST',
      url: `/worlds/${world.worldId}/quests/first_blood/claim`,
      headers: auth(),
      payload: { commandId, expectedRevision: snapshot.revision },
    });
    expect(claim.statusCode).toBe(200);
    const result = claim.json().data as { snapshot: Snapshot; reward: { gold: number } };
    expect(result.reward.gold).toBe(20);
    expect(result.snapshot.character.gold).toBe(snapshot.character.gold + 20);

    const replay = await app.inject({
      method: 'POST',
      url: `/worlds/${world.worldId}/quests/first_blood/claim`,
      headers: auth(),
      payload: { commandId, expectedRevision: snapshot.revision },
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.json().data.reward.gold).toBe(20);

    const again = await app.inject({
      method: 'POST',
      url: `/worlds/${world.worldId}/quests/first_blood/claim`,
      headers: auth(),
      payload: { commandId: randomUUID(), expectedRevision: result.snapshot.revision },
    });
    expect(again.statusCode).toBe(422);
  });

  it('accepts the elder quest once and exposes it as active', async () => {
    const world = await createWorld();
    const commandId = randomUUID();
    const response = await app.inject({
      method: 'POST',
      url: `/worlds/${world.worldId}/quests/elder_hunt/accept`,
      headers: auth(),
      payload: { commandId, expectedRevision: world.revision },
    });
    expect(response.statusCode).toBe(200);
    const result = response.json().data as {
      snapshot: Snapshot;
      quest: { status: string; id: string };
    };
    expect(result.quest.status).toBe('active');

    const replay = await app.inject({
      method: 'POST',
      url: `/worlds/${world.worldId}/quests/elder_hunt/accept`,
      headers: auth(),
      payload: { commandId, expectedRevision: world.revision },
    });
    expect(replay.statusCode).toBe(200);

    const again = await app.inject({
      method: 'POST',
      url: `/worlds/${world.worldId}/quests/elder_hunt/accept`,
      headers: auth(),
      payload: { commandId: randomUUID(), expectedRevision: result.snapshot.revision },
    });
    expect(again.statusCode).toBe(422);
  });
});
