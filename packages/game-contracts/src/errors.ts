import { z } from 'zod';

import { ISO_TIMESTAMP_PATTERN, PROTOCOL_VERSION } from './protocol.js';

/** Закрытый набор машинных кодов ошибок. Клиент не парсит тексты. */
export const ERROR_CODES = [
  'AUTH_REQUIRED',
  'INVALID_CREDENTIALS',
  'EMAIL_TAKEN',
  'EVENT_RESOLVED',
  'EVENT_UNAVAILABLE',
  'DUNGEON_ACTIVE',
  'COMBAT_STATE',
  'COMBAT_EXPIRED',
  'FORBIDDEN',
  'NOT_FOUND',
  'VALIDATION_FAILED',
  'REVISION_CONFLICT',
  'RATE_LIMITED',
  'INTERNAL',
] as const;

export const ErrorCodeSchema = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

export const ErrorBodySchema = z
  .object({
    code: ErrorCodeSchema,
    message: z.string().min(1),
    details: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export type ErrorBody = z.infer<typeof ErrorBodySchema>;

const envelopeFields = {
  requestId: z.string().min(1),
  serverTime: z.string().regex(ISO_TIMESTAMP_PATTERN),
  protocolVersion: z.string().regex(/^\d+\.\d+\.\d+$/),
};

/** Успешный конверт; данные типизируются схемой вызывающего. */
export function successEnvelopeSchema<T extends z.ZodType>(data: T) {
  return z
    .object({
      ok: z.literal(true),
      data,
      ...envelopeFields,
    })
    .strict();
}

export const ErrorEnvelopeSchema = z
  .object({
    ok: z.literal(false),
    error: ErrorBodySchema,
    ...envelopeFields,
  })
  .strict();

export type ErrorEnvelope = z.infer<typeof ErrorEnvelopeSchema>;

/** Конверт по умолчанию для ответов без типизированных данных. */
export const AckEnvelopeSchema = successEnvelopeSchema(
  z.object({ accepted: z.literal(true) }).strict(),
);

export function protocolVersionOf(): string {
  return PROTOCOL_VERSION;
}
