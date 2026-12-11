import { createRemoteJWKSet, jwtVerify } from 'jose';

import {
  type AuthClaims,
  AuthFailure,
  type AuthPort,
  type AuthSessionResult,
  type Jwks,
} from './types.js';

interface SupabaseSessionResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
}

export interface SupabaseAuthOptions {
  readonly baseUrl: string;
  readonly anonKey: string;
  readonly fetchImpl?: typeof fetch;
}

/**
 * Supabase Auth через REST. Токены проверяются по JWKS проекта.
 * Требуются асимметричные signing keys, иначе JWKS пуст (ADR-0007).
 */
export function createSupabaseAuth(options: SupabaseAuthOptions): AuthPort {
  const baseUrl = options.baseUrl.replace(/\/+$/, '');
  const issuer = `${baseUrl}/auth/v1`;
  const jwksUrl = new URL(`${issuer}/.well-known/jwks.json`);
  const remoteKeySet = createRemoteJWKSet(jwksUrl);
  const fetchImpl = options.fetchImpl ?? fetch;

  async function verify(token: string): Promise<AuthClaims> {
    const { payload } = await jwtVerify(token, remoteKeySet, {
      issuer,
      audience: 'authenticated',
    });
    if (typeof payload.sub !== 'string' || payload.sub.length === 0) {
      throw new AuthFailure('invalid_token', 'JWT не содержит sub');
    }
    return {
      sub: payload.sub,
      mode: 'supabase',
      ...(typeof payload.email === 'string' ? { email: payload.email } : {}),
    };
  }

  async function jwks(): Promise<Jwks> {
    const response = await fetchImpl(jwksUrl);
    if (!response.ok) throw new Error(`JWKS недоступен: HTTP ${response.status}`);
    return (await response.json()) as Jwks;
  }

  function headers(extra: Record<string, string> = {}): Record<string, string> {
    return {
      apikey: options.anonKey,
      'content-type': 'application/json',
      ...extra,
    };
  }

  function toSession(data: SupabaseSessionResponse): AuthSessionResult {
    return {
      accessToken: data.access_token,
      ...(data.refresh_token ? { refreshToken: data.refresh_token } : {}),
      expiresInSeconds: data.expires_in ?? 3600,
    };
  }

  async function signUp(input: { email: string; password: string }): Promise<AuthSessionResult> {
    const response = await fetchImpl(`${issuer}/signup`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ email: input.email, password: input.password }),
    });
    const body = (await response.json().catch(() => null)) as
      (SupabaseSessionResponse & { msg?: string; error_description?: string }) | null;
    if (!response.ok || !body?.access_token) {
      const message = `${body?.msg ?? ''} ${body?.error_description ?? ''}`.toLowerCase();
      if (response.status === 422 || message.includes('already')) {
        throw new AuthFailure('email_taken', 'Почта уже занята');
      }
      throw new AuthFailure('invalid_credentials', 'Не удалось зарегистрироваться');
    }
    return toSession(body);
  }

  async function signIn(input: { email: string; password: string }): Promise<AuthSessionResult> {
    const response = await fetchImpl(`${issuer}/token?grant_type=password`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ email: input.email, password: input.password }),
    });
    const body = (await response.json().catch(() => null)) as SupabaseSessionResponse | null;
    if (!response.ok || !body?.access_token) {
      throw new AuthFailure('invalid_credentials', 'Неверная почта или пароль');
    }
    return toSession(body);
  }

  async function refresh(refreshToken: string): Promise<AuthSessionResult> {
    const response = await fetchImpl(`${issuer}/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
    const body = (await response.json().catch(() => null)) as SupabaseSessionResponse | null;
    if (!response.ok || !body?.access_token) {
      throw new AuthFailure('invalid_token', 'Некорректный refresh-токен');
    }
    return toSession(body);
  }

  async function recover(email: string, redirectTo?: string): Promise<void> {
    const response = await fetchImpl(`${issuer}/recover`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ email, ...(redirectTo ? { redirect_to: redirectTo } : {}) }),
    });
    if (!response.ok) {
      throw new AuthFailure('invalid_request', 'Не удалось отправить письмо восстановления');
    }
  }

  async function updatePassword(accessToken: string, password: string): Promise<void> {
    const response = await fetchImpl(`${issuer}/user`, {
      method: 'PUT',
      headers: headers({ authorization: `Bearer ${accessToken}` }),
      body: JSON.stringify({ password }),
    });
    if (!response.ok) {
      throw new AuthFailure('invalid_token', 'Не удалось изменить пароль');
    }
  }

  async function signOut(accessToken: string): Promise<void> {
    const response = await fetchImpl(`${issuer}/logout`, {
      method: 'POST',
      headers: headers({ authorization: `Bearer ${accessToken}` }),
    });
    if (!response.ok && response.status !== 204) {
      throw new AuthFailure('invalid_token', 'Не удалось завершить сессию');
    }
  }

  return {
    mode: 'supabase',
    verify,
    jwks,
    signUp,
    signIn,
    refresh,
    recover,
    updatePassword,
    signOut,
  };
}
