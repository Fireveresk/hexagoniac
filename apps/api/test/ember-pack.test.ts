import { randomUUID } from 'node:crypto';

import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

const config = {
  ...loadConfig({ NODE_ENV: 'test', AUTH_MODE: 'local', LOG_LEVEL: 'silent' }),
  scenarioDir: 'content/scenarios/ember',
  themeDir: 'content/themes/ember',
};

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp({ config, logger: false });
});

afterAll(async () => {
  await app.close();
});

describe('ember pack', () => {
  it('starts with the alternative scenario without code changes', async () => {
    const login = await app.inject({
      method: 'POST',
      url: '/auth/dev-login',
      payload: { sub: 'ember-pack' },
    });
    const token = login.json().data.token as string;

    const response = await app.inject({
      method: 'POST',
      url: '/worlds',
      headers: { authorization: `Bearer ${token}` },
      payload: { commandId: randomUUID() },
    });

    expect(response.statusCode).toBe(200);
    const snapshot = response.json().data as {
      extent: { radius: number };
      cells: unknown[];
    };
    expect(snapshot.extent.radius).toBe(10);
    expect(snapshot.cells.length).toBeLessThan(469);
  });
});
