import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';

import { createLocalJWKSet, exportJWK, generateKeyPair, type JWK, jwtVerify, SignJWT } from 'jose';

import {
  type AuthClaims,
  AuthFailure,
  type AuthPort,
  type AuthSessionResult,
  type Jwks,
} from './types.js';

const ISSUER = 'hexrealms-local';
const AUDIENCE = 'hexrealms';
const KEY_ID = 'local-dev-1';
const ACCESS_TTL_SECONDS = 60 * 60;
const REFRESH_TTL_SECONDS = 7 * 24 * 60 * 60;

interface LocalUser {
  readonly sub: string;
  readonly email: string;
  readonly salt: string;
  readonly passwordHash: string;
}

function hashPassword(password: string, salt: string): string {
  return scryptSync(password, salt, 64).toString('hex');
}

/**
 * Локальный IdP для dev и CI: асимметричные JWT, локальный JWKS, auto-confirm.
 * Учётные записи живут в памяти процесса; dev-login остаётся для быстрого входа.
 * В production запрещён проверкой конфигурации (ADR-0007).
 */
export async function createLocalAuth(): Promise<AuthPort> {
  const { publicKey, privateKey } = await generateKeyPair('RS256');

  const publicJwk: JWK = {
    ...(await exportJWK(publicKey)),
    kid: KEY_ID,
    alg: 'RS256',
    use: 'sig',
  };
  const jwks: Jwks = { keys: [publicJwk] };
  const keySet = createLocalJWKSet(jwks);

  const users = new Map<string, LocalUser>();
  const revoked = new Set<string>();

  async function signToken(
    subject: string,
    email: string,
    type: 'access' | 'refresh',
    ttlSeconds: number,
  ): Promise<string> {
    return new SignJWT({ email, typ: type })
      .setProtectedHeader({ alg: 'RS256', kid: KEY_ID })
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setSubject(subject)
      .setJti(randomUUID())
      .setIssuedAt()
      .setExpirationTime(`${ttlSeconds}s`)
      .sign(privateKey);
  }

  async function issueSession(user: LocalUser): Promise<AuthSessionResult> {
    return {
      accessToken: await signToken(user.sub, user.email, 'access', ACCESS_TTL_SECONDS),
      refreshToken: await signToken(user.sub, user.email, 'refresh', REFRESH_TTL_SECONDS),
      expiresInSeconds: ACCESS_TTL_SECONDS,
    };
  }

  async function verify(token: string): Promise<AuthClaims> {
    if (revoked.has(token)) throw new AuthFailure('invalid_token', 'Токен отозван');
    const { payload } = await jwtVerify(token, keySet, { issuer: ISSUER, audience: AUDIENCE });
    if (payload.typ !== 'access') throw new AuthFailure('invalid_token', 'Ожидается access-токен');
    if (typeof payload.sub !== 'string' || payload.sub.length === 0) {
      throw new AuthFailure('invalid_token', 'JWT без sub');
    }
    return {
      sub: payload.sub,
      mode: 'local',
      ...(typeof payload.email === 'string' ? { email: payload.email } : {}),
    };
  }

  async function signUp(input: { email: string; password: string }): Promise<AuthSessionResult> {
    const email = input.email.trim().toLowerCase();
    if (users.has(email)) throw new AuthFailure('email_taken', 'Почта уже занята');

    const salt = randomBytes(16).toString('hex');
    const user: LocalUser = {
      sub: randomUUID(),
      email,
      salt,
      passwordHash: hashPassword(input.password, salt),
    };
    users.set(email, user);
    return issueSession(user);
  }

  async function signIn(input: { email: string; password: string }): Promise<AuthSessionResult> {
    const email = input.email.trim().toLowerCase();
    const user = users.get(email);
    if (!user) throw new AuthFailure('invalid_credentials', 'Неверная почта или пароль');

    const actual = Buffer.from(hashPassword(input.password, user.salt), 'hex');
    const expected = Buffer.from(user.passwordHash, 'hex');
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      throw new AuthFailure('invalid_credentials', 'Неверная почта или пароль');
    }
    return issueSession(user);
  }

  async function refresh(refreshToken: string): Promise<AuthSessionResult> {
    if (revoked.has(refreshToken)) throw new AuthFailure('invalid_token', 'Токен отозван');
    let payload: Record<string, unknown>;
    try {
      const verified = await jwtVerify(refreshToken, keySet, {
        issuer: ISSUER,
        audience: AUDIENCE,
      });
      payload = verified.payload as Record<string, unknown>;
    } catch {
      throw new AuthFailure('invalid_token', 'Некорректный refresh-токен');
    }
    if (payload.typ !== 'refresh' || typeof payload.sub !== 'string') {
      throw new AuthFailure('invalid_token', 'Некорректный refresh-токен');
    }
    const email = typeof payload.email === 'string' ? payload.email : '';
    return {
      accessToken: await signToken(payload.sub, email, 'access', ACCESS_TTL_SECONDS),
      refreshToken: await signToken(payload.sub, email, 'refresh', REFRESH_TTL_SECONDS),
      expiresInSeconds: ACCESS_TTL_SECONDS,
    };
  }

  async function signOut(accessToken: string): Promise<void> {
    revoked.add(accessToken);
  }

  async function issueDevToken(subject: string): Promise<string> {
    return signToken(subject, `${subject}@local`, 'access', ACCESS_TTL_SECONDS);
  }

  return {
    mode: 'local',
    verify,
    jwks: async () => jwks,
    signUp,
    signIn,
    refresh,
    signOut,
    issueDevToken,
  };
}

export const LOCAL_AUTH_TOKEN_TTL_SECONDS = ACCESS_TTL_SECONDS;
