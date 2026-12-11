import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { buildApp } from '../src/app.js';
import type { AuthPort } from '../src/auth/types.js';
import { loadConfig } from '../src/config.js';

const recover = vi.fn(async () => undefined);
const updatePassword = vi.fn(async () => undefined);
const auth: AuthPort = {
  mode: 'supabase',
  verify: async () => ({ sub: 'user-1', mode: 'supabase' }),
  jwks: async () => ({ keys: [] }),
  recover,
  updatePassword,
};

const config = loadConfig({
  NODE_ENV: 'test',
  AUTH_MODE: 'supabase',
  SUPABASE_URL: 'https://project.supabase.co',
  SUPABASE_ANON_KEY: 'anon',
  PUBLIC_APP_URL: 'https://app.example.com',
  LOG_LEVEL: 'silent',
});

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp({ config, auth, logger: false });
});

afterAll(async () => {
  await app.close();
});

describe('supabase auth routes', () => {
  it('accepts a recovery request and hides whether the email exists', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/recover',
      payload: { email: 'player@example.com' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data).toEqual({ sent: true });
    expect(recover).toHaveBeenCalledWith(
      'player@example.com',
      'https://app.example.com/reset-password',
    );
  });

  it('validates the recovery email', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/recover',
      payload: { email: 'not-an-email' },
    });

    expect(response.statusCode).toBe(422);
    expect(response.json().error.code).toBe('VALIDATION_FAILED');
  });

  it('requires a token to update the password', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/password',
      payload: { password: 'new-password-123' },
    });

    expect(response.statusCode).toBe(401);
  });

  it('updates the password with the recovery access token', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/password',
      headers: { authorization: 'Bearer recovery-token' },
      payload: { password: 'new-password-123' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data).toEqual({ updated: true });
    expect(updatePassword).toHaveBeenCalledWith('recovery-token', 'new-password-123');
  });

  it('rejects a short password', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/password',
      headers: { authorization: 'Bearer recovery-token' },
      payload: { password: 'short' },
    });

    expect(response.statusCode).toBe(422);
  });
});
