import { describe, expect, it, vi } from 'vitest';

import { ApiClientError, createApiClient } from '../src/api/client';

const META = {
  protocolVersion: '0.2.0',
  engineVersion: '0.1.0',
  worldgenVersion: '1',
  authMode: 'local',
  packs: [],
};

function ok(data: unknown): Record<string, unknown> {
  return {
    ok: true,
    data,
    requestId: 'req-1',
    serverTime: '2026-12-10T00:00:00Z',
    protocolVersion: '0.2.0',
  };
}

function error(code: string): Record<string, unknown> {
  return {
    ok: false,
    error: { code, message: 'nope' },
    requestId: 'req-2',
    serverTime: '2026-12-10T00:00:00Z',
    protocolVersion: '0.2.0',
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('api client', () => {
  it('parses a successful envelope', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => jsonResponse(ok(META)));
    const client = createApiClient({ baseUrl: 'http://api', fetchImpl });

    await expect(client.meta()).resolves.toMatchObject({ protocolVersion: '0.2.0' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0]?.[0]).toBe('http://api/meta');
  });

  it('sends the bearer token and JSON body for dev login', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      jsonResponse(ok({ token: 'a.b.c', tokenType: 'Bearer', expiresInSeconds: 3600 })),
    );
    const client = createApiClient({
      baseUrl: 'http://api/',
      getToken: () => 'stored-token',
      fetchImpl,
    });

    const result = await client.devLogin('user-1');
    expect(result.token).toBe('a.b.c');

    const call = fetchImpl.mock.calls[0];
    if (!call) throw new Error('fetch не был вызван');
    const init = call[1];
    if (!init) throw new Error('init не передан');

    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ sub: 'user-1' }));
    const headers = init.headers as Headers;
    expect(headers.get('authorization')).toBe('Bearer stored-token');
    expect(headers.get('content-type')).toBe('application/json');
  });

  it('maps an error envelope to a typed client error', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => jsonResponse(error('AUTH_REQUIRED'), 401));
    const client = createApiClient({ baseUrl: 'http://api', fetchImpl });

    await expect(client.me()).rejects.toMatchObject({
      name: 'ApiClientError',
      code: 'AUTH_REQUIRED',
      status: 401,
    });
  });

  it('rejects a malformed success envelope', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => jsonResponse({ ok: true }));
    const client = createApiClient({ baseUrl: 'http://api', fetchImpl });

    await expect(client.meta()).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });

  it('reports network failures distinctly', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => {
      throw new Error('offline');
    });
    const client = createApiClient({ baseUrl: 'http://api', fetchImpl });

    const failure = client.health().catch((cause: unknown) => cause);
    await expect(failure).resolves.toBeInstanceOf(ApiClientError);
    await expect(failure).resolves.toMatchObject({ code: 'NETWORK', status: 0 });
  });

  it('refreshes a session without sending the old access token', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      jsonResponse(
        ok({
          accessToken: 'new-access',
          refreshToken: 'new-refresh',
          tokenType: 'Bearer',
          expiresInSeconds: 3600,
        }),
      ),
    );
    const client = createApiClient({
      baseUrl: 'http://api',
      getToken: () => 'old-access',
      fetchImpl,
    });

    await expect(client.refresh('old-refresh')).resolves.toMatchObject({
      accessToken: 'new-access',
      refreshToken: 'new-refresh',
    });
    const call = fetchImpl.mock.calls[0];
    if (!call) throw new Error('fetch не был вызван');
    expect(call[1]?.body).toBe(JSON.stringify({ refreshToken: 'old-refresh' }));
    expect((call[1]?.headers as Headers).get('authorization')).toBeNull();
  });

  it('uses an explicit recovery token for password update', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => jsonResponse(ok({ updated: true })));
    const client = createApiClient({ baseUrl: 'http://api', fetchImpl });

    await expect(client.updatePassword('new-password-123', 'recovery-token')).resolves.toEqual({
      updated: true,
    });
    const call = fetchImpl.mock.calls[0];
    if (!call) throw new Error('fetch не был вызван');
    expect(call[0]).toBe('http://api/auth/password');
    expect((call[1]?.headers as Headers).get('authorization')).toBe('Bearer recovery-token');
    expect(call[1]?.body).toBe(JSON.stringify({ password: 'new-password-123' }));
  });

  it('requests a recovery email and logs out with the bearer token', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      if (String(input).endsWith('/auth/recover')) return jsonResponse(ok({ sent: true }));
      return jsonResponse(ok({ accepted: true }));
    });
    const client = createApiClient({
      baseUrl: 'http://api',
      getToken: () => 'stored-token',
      fetchImpl,
    });

    await expect(client.recover('player@example.com')).resolves.toEqual({ sent: true });
    await expect(client.logout()).resolves.toBeUndefined();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const logoutCall = fetchImpl.mock.calls[1];
    if (!logoutCall) throw new Error('logout не вызван');
    expect((logoutCall[1]?.headers as Headers).get('authorization')).toBe('Bearer stored-token');
  });
});
