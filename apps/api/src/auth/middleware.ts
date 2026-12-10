import type { FastifyReply, FastifyRequest } from 'fastify';

import { ApiError } from '../errors.js';
import type { AuthClaims, AuthPort } from './types.js';

declare module 'fastify' {
  interface FastifyRequest {
    auth: AuthClaims | null;
  }
}

export function readBearerToken(header: string | undefined): string {
  if (!header) {
    throw new ApiError('AUTH_REQUIRED', 401, 'Требуется заголовок Authorization');
  }
  const [scheme, token] = header.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) {
    throw new ApiError('AUTH_REQUIRED', 401, 'Ожидается Bearer-токен');
  }
  return token;
}

export function requireAuth(auth: AuthPort) {
  return async (request: FastifyRequest, _reply: FastifyReply): Promise<void> => {
    const token = readBearerToken(request.headers.authorization);
    try {
      request.auth = await auth.verify(token);
    } catch {
      // Не раскрываем причину: истёк, неверная подпись и чужой issuer неразличимы для клиента.
      throw new ApiError('AUTH_REQUIRED', 401, 'Недействительный токен');
    }
  };
}
