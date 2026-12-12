import { randomUUID } from 'node:crypto';

import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

const config = loadConfig({ NODE_ENV: 'test', AUTH_MODE: 'local', LOG_LEVEL: 'silent' });

interface Cell {
  coord: { q: number; r: number };
  eventId?: string;
  eventKind?: string;
}

interface Snapshot {
  worldId: string;
  revision: number;
  character: { gold: number; xp?: number; level?: number };
  cells: Cell[];
}

interface CombatData {
  combat: {
    combatId: string;
    status: string;
    revision: number;
    round: number;
    combatants: Array<{ id: string; side: string; hp: number; maxHp: number }>;
    log: Array<{ action: string; damage: number }>;
    rewards?: { xp: number; gold: number };
  };
  snapshot: Snapshot;
  reward?: { xp: number; gold: number };
}

let app: FastifyInstance;
let token: string;
let otherToken: string;

beforeAll(async () => {
  app = await buildApp({ config, logger: false });
  const login = await app.inject({
    method: 'POST',
    url: '/auth/dev-login',
    payload: { sub: 'combat-tester' },
  });
  token = login.json().data.token as string;
  const other = await app.inject({
    method: 'POST',
    url: '/auth/dev-login',
    payload: { sub: 'combat-other' },
  });
  otherToken = other.json().data.token as string;
});

afterAll(async () => {
  await app.close();
});

function auth(value = token) {
  return { authorization: `Bearer ${value}` };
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

async function findWorldWith(kind: string): Promise<{ world: Snapshot; eventId: string }> {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const world = await createWorld();
    const cell = world.cells.find((item) => item.eventKind === kind && item.eventId);
    if (cell?.eventId) return { world, eventId: cell.eventId };
  }
  throw new Error(`не удалось найти событие ${kind}`);
}

function start(world: Snapshot, eventId: string, commandId = randomUUID()) {
  return app.inject({
    method: 'POST',
    url: `/worlds/${world.worldId}/combat/start`,
    headers: auth(),
    payload: { commandId, expectedRevision: world.revision, eventId },
  });
}

function action(combat: CombatData, body: Record<string, unknown>, expectedRevision: number) {
  return app.inject({
    method: 'POST',
    url: `/combat/${combat.combat.combatId}/action`,
    headers: auth(),
    payload: { commandId: randomUUID(), expectedRevision, action: body },
  });
}

describe('combat sessions', () => {
  it('starts a combat from a battle event and removes the event', async () => {
    const { world, eventId } = await findWorldWith('battle');
    const response = await start(world, eventId);
    expect(response.statusCode).toBe(200);

    const result = response.json().data as CombatData;
    expect(result.combat.combatants.filter((item) => item.side === 'player')).toHaveLength(1);
    expect(result.combat.combatants.filter((item) => item.side === 'enemy').length).toBeGreaterThan(
      0,
    );
    expect(result.combat.status).toBe('actor_turn');
    expect(result.combat.revision).toBe(0);

    const source = world.cells.find((cell) => cell.eventId === eventId);
    const eventCell = result.snapshot.cells.find(
      (item) => item.coord.q === source?.coord.q && item.coord.r === source?.coord.r,
    );
    expect(eventCell?.eventId).toBeUndefined();
  });

  it('starts a group combat from an ambush event', async () => {
    const { world, eventId } = await findWorldWith('ambush');
    const response = await start(world, eventId);
    expect(response.statusCode).toBe(200);
    const result = response.json().data as CombatData;
    expect(result.combat.combatants.filter((item) => item.side === 'enemy')).toHaveLength(2);
  });

  it('reaches victory, grants rewards once and replays the final action', async () => {
    const { world, eventId } = await findWorldWith('battle');
    const started = await start(world, eventId);
    let result = started.json().data as CombatData;
    let finalCommand = randomUUID();
    let lastRevision = result.combat.revision;
    let lastPayload: Record<string, unknown> = { type: 'attack', targetId: '' };

    let powerUsed = false;
    for (let turn = 0; turn < 20 && result.combat.status === 'actor_turn'; turn += 1) {
      const target = result.combat.combatants.find((item) => item.side === 'enemy' && item.hp > 0);
      expect(target).toBeDefined();
      lastPayload = powerUsed
        ? { type: 'attack', targetId: target?.id }
        : { type: 'power_strike', targetId: target?.id };
      powerUsed = true;
      lastRevision = result.combat.revision;
      finalCommand = randomUUID();

      const response = await app.inject({
        method: 'POST',
        url: `/combat/${result.combat.combatId}/action`,
        headers: auth(),
        payload: {
          commandId: finalCommand,
          expectedRevision: result.combat.revision,
          action: lastPayload,
        },
      });
      expect(response.statusCode).toBe(200);
      result = response.json().data as CombatData;
    }

    expect(result.combat.status).toBe('victory');
    expect(result.reward?.xp).toBeGreaterThan(0);
    expect(result.reward?.gold).toBeGreaterThan(0);
    expect(result.snapshot.character.gold).toBeGreaterThanOrEqual(result.reward?.gold ?? 0);

    const replay = await app.inject({
      method: 'POST',
      url: `/combat/${result.combat.combatId}/action`,
      headers: auth(),
      payload: {
        commandId: finalCommand,
        expectedRevision: lastRevision,
        action: lastPayload,
      },
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.json().data.combat.status).toBe('victory');

    const pushed = await action(result, { type: 'defend' }, result.combat.revision);
    expect(pushed.statusCode).toBe(409);

    const inventory = await app.inject({
      method: 'GET',
      url: `/worlds/${result.snapshot.worldId}/inventory`,
      headers: auth(),
    });
    expect(inventory.statusCode).toBe(200);
    expect(inventory.json().data.gold).toBe(result.snapshot.character.gold);
  });

  it('supports a terminal retreat without rewards', async () => {
    const { world, eventId } = await findWorldWith('battle');
    const started = await start(world, eventId);
    const result = started.json().data as CombatData;

    const response = await action(result, { type: 'retreat' }, result.combat.revision);
    expect(response.statusCode).toBe(200);
    const after = response.json().data as CombatData;
    expect(after.combat.status).toBe('retreat');
    expect(after.reward).toBeUndefined();

    const reconnect = await app.inject({
      method: 'GET',
      url: `/combat/${after.combat.combatId}`,
      headers: auth(),
    });
    expect(reconnect.statusCode).toBe(200);
    expect(reconnect.json().data.combat.status).toBe('retreat');
  });

  it('rejects a stale revision and a foreign combat', async () => {
    const { world, eventId } = await findWorldWith('battle');
    const started = await start(world, eventId);
    const result = started.json().data as CombatData;

    const stale = await action(result, { type: 'defend' }, 99);
    expect(stale.statusCode).toBe(409);
    expect(stale.json().error.code).toBe('REVISION_CONFLICT');

    const foreign = await app.inject({
      method: 'GET',
      url: `/combat/${result.combat.combatId}`,
      headers: auth(otherToken),
    });
    expect(foreign.statusCode).toBe(404);
  });

  it('rejects starting combat from a non-battle event', async () => {
    const { world, eventId } = await findWorldWith('chest');
    const response = await start(world, eventId);
    expect(response.statusCode).toBe(422);
  });
});
