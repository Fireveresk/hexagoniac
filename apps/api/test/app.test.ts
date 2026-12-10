import { PROTOCOL_VERSION } from '@hexrealms/game-contracts';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';

import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

const config = loadConfig({ NODE_ENV: 'test', AUTH_MODE: 'local', LOG_LEVEL: 'silent' });

let app: FastifyInstance | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

async function start(rateLimit?: { windowMs: number; max: number }): Promise<FastifyInstance> {
  app = await buildApp({ config, logger: false, ...(rateLimit ? { rateLimit } : {}) });
  return app;
}

describe('health and meta', () => {
  it('reports health without authentication', async () => {
    const server = await start();
    const response = await server.inject({ method: 'GET', url: '/health' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ ok: true, data: { status: 'ok' } });
  });

  it('exposes protocol versions', async () => {
    const server = await start();
    const response = await server.inject({ method: 'GET', url: '/meta' });
    expect(response.statusCode).toBe(200);
    expect(response.json().data).toMatchObject({
      protocolVersion: PROTOCOL_VERSION,
      engineVersion: '0.1.0',
      worldgenVersion: '1',
      authMode: 'local',
    });
  });
});

describe('authentication', () => {
  it('rejects a protected route without a token', async () => {
    const server = await start();
    const response = await server.inject({ method: 'GET', url: '/me' });
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({
      ok: false,
      error: { code: 'AUTH_REQUIRED' },
      protocolVersion: PROTOCOL_VERSION,
    });
    expect(response.json().requestId).toBeTruthy();
  });

  it('issues a dev token and accepts it', async () => {
    const server = await start();
    const login = await server.inject({
      method: 'POST',
      url: '/auth/dev-login',
      payload: { sub: 'user-1' },
    });
    expect(login.statusCode).toBe(200);
    const token = login.json().data.token as string;
    expect(token.split('.')).toHaveLength(3);

    const me = await server.inject({
      method: 'GET',
      url: '/me',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json().data).toEqual({ sub: 'user-1', mode: 'local' });
  });

  it('rejects a malformed token', async () => {
    const server = await start();
    const response = await server.inject({
      method: 'GET',
      url: '/me',
      headers: { authorization: 'Bearer not-a-jwt' },
    });
    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('AUTH_REQUIRED');
  });

  it('validates the dev-login body', async () => {
    const server = await start();
    const response = await server.inject({
      method: 'POST',
      url: '/auth/dev-login',
      payload: { sub: '' },
    });
    expect(response.statusCode).toBe(422);
    expect(response.json().error.code).toBe('VALIDATION_FAILED');
  });

  it('publishes the local JWKS with a signing key', async () => {
    const server = await start();
    const response = await server.inject({ method: 'GET', url: '/auth/jwks' });
    expect(response.statusCode).toBe(200);
    const body = response.json() as { keys: Array<{ kid: string; alg: string }> };
    expect(body.keys).toHaveLength(1);
    expect(body.keys[0]).toMatchObject({ kid: 'local-dev-1', alg: 'RS256' });
  });
});

describe('error envelope', () => {
  it('returns a machine-readable 404', async () => {
    const server = await start();
    const response = await server.inject({ method: 'GET', url: '/does-not-exist' });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
  });

  it('rate limits public endpoints', async () => {
    const server = await start({ windowMs: 60_000, max: 2 });
    const first = await server.inject({ method: 'GET', url: '/meta' });
    const second = await server.inject({ method: 'GET', url: '/meta' });
    const third = await server.inject({ method: 'GET', url: '/meta' });
    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);
    expect(third.statusCode).toBe(429);
    expect(third.json().error.code).toBe('RATE_LIMITED');
  });
});

describe('configuration', () => {
  it('forbids the local adapter in production', () => {
    expect(() => loadConfig({ NODE_ENV: 'production', AUTH_MODE: 'local' })).toThrow(
      /Локальный auth-адаптер запрещён/,
    );
  });

  it('requires SUPABASE_URL for supabase mode', () => {
    expect(() => loadConfig({ NODE_ENV: 'production', AUTH_MODE: 'supabase' })).toThrow(
      /SUPABASE_URL обязателен/,
    );
  });
});
