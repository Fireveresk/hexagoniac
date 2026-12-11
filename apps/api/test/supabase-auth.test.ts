import { describe, expect, it, vi } from 'vitest';

import { createSupabaseAuth } from '../src/auth/supabase.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('supabase auth adapter', () => {
  it('sends a recovery email with redirect_to', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => jsonResponse({}));
    const auth = createSupabaseAuth({
      baseUrl: 'https://project.supabase.co/',
      anonKey: 'anon',
      fetchImpl,
    });

    await auth.recover?.('player@example.com', 'https://app.example.com/reset-password');

    const call = fetchImpl.mock.calls[0];
    if (!call) throw new Error('fetch не был вызван');
    expect(call[0]).toBe('https://project.supabase.co/auth/v1/recover');
    expect(call[1]?.body).toBe(
      JSON.stringify({
        email: 'player@example.com',
        redirect_to: 'https://app.example.com/reset-password',
      }),
    );
    expect((call[1]?.headers as Record<string, string>).apikey).toBe('anon');
  });

  it('updates the password with the recovery access token', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => jsonResponse({}));
    const auth = createSupabaseAuth({
      baseUrl: 'https://project.supabase.co',
      anonKey: 'anon',
      fetchImpl,
    });

    await auth.updatePassword?.('recovery-token', 'new-password-123');

    const call = fetchImpl.mock.calls[0];
    if (!call) throw new Error('fetch не был вызван');
    expect(call[0]).toBe('https://project.supabase.co/auth/v1/user');
    expect(call[1]?.method).toBe('PUT');
    expect((call[1]?.headers as Record<string, string>).authorization).toBe(
      'Bearer recovery-token',
    );
    expect(call[1]?.body).toBe(JSON.stringify({ password: 'new-password-123' }));
  });

  it('refreshes tokens through grant_type=refresh_token', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      jsonResponse({
        access_token: 'new-access',
        refresh_token: 'new-refresh',
        expires_in: 3600,
      }),
    );
    const auth = createSupabaseAuth({
      baseUrl: 'https://project.supabase.co',
      anonKey: 'anon',
      fetchImpl,
    });

    await expect(auth.refresh?.('old-refresh')).resolves.toMatchObject({
      accessToken: 'new-access',
      refreshToken: 'new-refresh',
      expiresInSeconds: 3600,
    });
    const call = fetchImpl.mock.calls[0];
    if (!call) throw new Error('fetch не был вызван');
    expect(call[0]).toBe('https://project.supabase.co/auth/v1/token?grant_type=refresh_token');
    expect(call[1]?.body).toBe(JSON.stringify({ refresh_token: 'old-refresh' }));
  });

  it('fails closed on an invalid recovery token', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => jsonResponse({ msg: 'invalid' }, 401));
    const auth = createSupabaseAuth({
      baseUrl: 'https://project.supabase.co',
      anonKey: 'anon',
      fetchImpl,
    });

    await expect(auth.updatePassword?.('bad-token', 'new-password-123')).rejects.toMatchObject({
      reason: 'invalid_token',
    });
  });
});
