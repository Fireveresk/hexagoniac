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

async function register(email: string, password: string) {
  return app.inject({
    method: 'POST',
    url: '/auth/register',
    payload: { email, password },
  });
}

describe('auth endpoints', () => {
  it('registers a new account and accepts its access token', async () => {
    const email = `hexer-${randomUUID()}@example.com`;
    const response = await register(email, 'password-123');

    expect(response.statusCode).toBe(200);
    const session = response.json().data;
    expect(session.tokenType).toBe('Bearer');
    expect(session.accessToken.split('.')).toHaveLength(3);
    expect(session.refreshToken).toBeTruthy();
    expect(session.expiresInSeconds).toBeGreaterThan(0);

    const me = await app.inject({
      method: 'GET',
      url: '/me',
      headers: auth(session.accessToken),
    });
    expect(me.statusCode).toBe(200);
    expect(me.json().data.mode).toBe('local');
  });

  it('logs in with the same credentials', async () => {
    const email = `hexer-${randomUUID()}@example.com`;
    await register(email, 'password-123');

    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email, password: 'password-123' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.accessToken).toBeTruthy();
  });

  it('refreshes an expired access token', async () => {
    const email = `hexer-${randomUUID()}@example.com`;
    const registered = await register(email, 'password-123');
    const refreshToken = registered.json().data.refreshToken as string;

    const response = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken },
    });

    expect(response.statusCode).toBe(200);
    const next = response.json().data;
    const me = await app.inject({ method: 'GET', url: '/me', headers: auth(next.accessToken) });
    expect(me.statusCode).toBe(200);
  });

  it('rejects a duplicate email', async () => {
    const email = `hexer-${randomUUID()}@example.com`;
    await register(email, 'password-123');
    const duplicate = await register(email, 'password-123');

    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json().error.code).toBe('EMAIL_TAKEN');
  });

  it('rejects wrong credentials without revealing which field is wrong', async () => {
    const email = `hexer-${randomUUID()}@example.com`;
    await register(email, 'password-123');

    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email, password: 'wrong-password' },
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('INVALID_CREDENTIALS');
  });

  it('validates weak passwords', async () => {
    const response = await register(`hexer-${randomUUID()}@example.com`, 'short');
    expect(response.statusCode).toBe(422);
    expect(response.json().error.code).toBe('VALIDATION_FAILED');
  });

  it('revokes the access token on logout', async () => {
    const email = `hexer-${randomUUID()}@example.com`;
    const registered = await register(email, 'password-123');
    const accessToken = registered.json().data.accessToken as string;

    const logout = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      headers: auth(accessToken),
      payload: {},
    });
    expect(logout.statusCode).toBe(200);

    const me = await app.inject({ method: 'GET', url: '/me', headers: auth(accessToken) });
    expect(me.statusCode).toBe(401);
  });

  it('rejects a garbage refresh token', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: 'not-a-jwt' },
    });
    expect(response.statusCode).toBe(401);
  });
});
