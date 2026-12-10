import { z } from 'zod';

import { ENGINE_VERSION, PROTOCOL_VERSION, SEMVER_PATTERN, WORLDGEN_VERSION } from './protocol.js';

export const AuthModeSchema = z.enum(['local', 'supabase']);
export type AuthMode = z.infer<typeof AuthModeSchema>;

export const HealthSchema = z
  .object({
    status: z.literal('ok'),
    uptimeSeconds: z.number().int().nonnegative(),
  })
  .strict();

export type Health = z.infer<typeof HealthSchema>;

export const ReadySchema = z
  .object({
    status: z.literal('ready'),
    authMode: AuthModeSchema,
    protocolVersion: z.string().regex(SEMVER_PATTERN),
  })
  .strict();

export type Ready = z.infer<typeof ReadySchema>;

export const MetaSchema = z
  .object({
    protocolVersion: z.string().regex(SEMVER_PATTERN),
    engineVersion: z.string().regex(SEMVER_PATTERN),
    worldgenVersion: z.string().min(1),
    authMode: AuthModeSchema,
    packs: z.array(z.string().min(1)).max(100),
  })
  .strict();

export type Meta = z.infer<typeof MetaSchema>;

export const MeSchema = z
  .object({
    sub: z.string().min(1),
    mode: AuthModeSchema,
  })
  .strict();

export type Me = z.infer<typeof MeSchema>;

export const DevLoginResultSchema = z
  .object({
    token: z.string().min(1),
    tokenType: z.literal('Bearer'),
    expiresInSeconds: z.number().int().positive(),
  })
  .strict();

export type DevLoginResult = z.infer<typeof DevLoginResultSchema>;

/** Значения по умолчанию для проверки совместимости на клиенте. */
export const CURRENT_VERSIONS = {
  protocol: PROTOCOL_VERSION,
  engine: ENGINE_VERSION,
  worldgen: WORLDGEN_VERSION,
} as const;
