import type { JWK } from 'jose';

import type { AuthMode } from '../config.js';

export interface AuthClaims {
  readonly sub: string;
  readonly mode: AuthMode;
  readonly email?: string;
}

export interface Jwks {
  keys: JWK[];
}

export interface AuthSessionResult {
  readonly accessToken: string;
  readonly refreshToken?: string;
  readonly expiresInSeconds: number;
}

export type AuthFailureReason =
  'invalid_credentials' | 'email_taken' | 'invalid_token' | 'invalid_request';

/** Ожидаемая ошибка IdP: маршруты API отображают её в машинный код конверта. */
export class AuthFailure extends Error {
  readonly reason: AuthFailureReason;

  constructor(reason: AuthFailureReason, message: string) {
    super(message);
    this.name = 'AuthFailure';
    this.reason = reason;
  }
}

/**
 * Единая точка доступа к IdP. API и домен не знают, Supabase это или локальный адаптер.
 */
export interface AuthPort {
  readonly mode: AuthMode;
  verify(token: string): Promise<AuthClaims>;
  jwks(): Promise<Jwks>;
  signUp?(input: { email: string; password: string }): Promise<AuthSessionResult>;
  signIn?(input: { email: string; password: string }): Promise<AuthSessionResult>;
  refresh?(refreshToken: string): Promise<AuthSessionResult>;
  recover?(email: string, redirectTo?: string): Promise<void>;
  updatePassword?(accessToken: string, password: string): Promise<void>;
  signOut?(accessToken: string): Promise<void>;
  /** Только локальный адаптер: выпуск токена для dev/CI. В production недоступен. */
  issueDevToken?(subject: string): Promise<string>;
}
