import { type ErrorCode, PROTOCOL_VERSION } from '@hexrealms/game-contracts';
import type { FastifyReply } from 'fastify';

/**
 * Ошибка приложения с машинным кодом и HTTP-статусом.
 * В ответ клиенту попадает только code/message/details — без стека.
 */
export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly statusCode: number;
  readonly details?: Record<string, unknown>;

  constructor(
    code: ErrorCode,
    statusCode: number,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.statusCode = statusCode;
    if (details) this.details = details;
  }
}

export function sendError(reply: FastifyReply, requestId: string, error: ApiError) {
  const body = {
    ok: false as const,
    error: {
      code: error.code,
      message: error.message,
      ...(error.details ? { details: error.details } : {}),
    },
    requestId,
    serverTime: new Date().toISOString(),
    protocolVersion: PROTOCOL_VERSION,
  };
  return reply.code(error.statusCode).send(body);
}

/** Успешный ответ в едином конверте (MD-12). */
export function sendOk<T>(reply: FastifyReply, requestId: string, data: T) {
  return reply.send({
    ok: true as const,
    data,
    requestId,
    serverTime: new Date().toISOString(),
    protocolVersion: PROTOCOL_VERSION,
  });
}
