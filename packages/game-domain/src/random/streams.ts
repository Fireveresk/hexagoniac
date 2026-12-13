import { createHash } from 'node:crypto';

import { createRng, type Rng, type RngState } from './xoshiro.js';

/** Независимые потоки случайности. Потребитель не может занять чужой поток. */
export const RNG_PURPOSES = ['worldgen', 'events', 'combat', 'loot', 'dungeon', 'roam'] as const;
export type RngPurpose = (typeof RNG_PURPOSES)[number];

/**
 * Seed потока = SHA-256(seed | worldgenVersion | purpose | streamId), первые 16 байт.
 * Домен детерминирован и не использует Math.random (ADR-0003).
 */
export function deriveRngState(
  seed: string,
  worldgenVersion: string,
  purpose: RngPurpose,
  streamId = 'default',
): RngState {
  const digest = createHash('sha256')
    .update(`${seed}|${worldgenVersion}|${purpose}|${streamId}`, 'utf8')
    .digest();
  return [
    digest.readUInt32LE(0),
    digest.readUInt32LE(4),
    digest.readUInt32LE(8),
    digest.readUInt32LE(12),
  ] as const;
}

export function createStream(
  seed: string,
  worldgenVersion: string,
  purpose: RngPurpose,
  streamId = 'default',
): Rng {
  return createRng(deriveRngState(seed, worldgenVersion, purpose, streamId));
}
