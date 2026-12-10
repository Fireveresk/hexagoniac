import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import {
  ENGINE_VERSION,
  PackAssetPathSchema,
  PackKindSchema,
  SEMVER_PATTERN,
} from '@hexrealms/game-contracts';
import { z } from 'zod';

export const PackRegistryEntrySchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{1,63}$/),
    kind: PackKindSchema,
    path: PackAssetPathSchema,
    version: z.string().regex(SEMVER_PATTERN),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    engineRange: z.string().min(1),
  })
  .strict();

export const PackRegistrySchema = z
  .object({
    schemaVersion: z.string().regex(SEMVER_PATTERN),
    entries: z.array(PackRegistryEntrySchema).min(1).max(200),
  })
  .strict();

export type PackRegistryEntry = z.infer<typeof PackRegistryEntrySchema>;
export type PackRegistry = z.infer<typeof PackRegistrySchema>;

type Version = readonly [number, number, number];

function parseVersion(value: string): Version {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(value);
  if (!match) throw new Error(`Некорректная версия: ${value}`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function compare(a: Version, b: Version): number {
  for (let index = 0; index < 3; index += 1) {
    const left = a[index] ?? 0;
    const right = b[index] ?? 0;
    if (left !== right) return left < right ? -1 : 1;
  }
  return 0;
}

/** Поддерживает диапазон вида ">=0.1.0 <1.0.0". */
export function isEngineCompatible(range: string, engineVersion: string): boolean {
  const match = /^>=(\d+\.\d+\.\d+) <(\d+\.\d+\.\d+)$/.exec(range.trim());
  if (!match) throw new Error(`Некорректный engineRange: ${range}`);
  const engine = parseVersion(engineVersion);
  const min = parseVersion(match[1] ?? '');
  const max = parseVersion(match[2] ?? '');
  return compare(engine, min) >= 0 && compare(engine, max) < 0;
}

function sha256(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}

function manifestName(entry: PackRegistryEntry): string {
  return entry.kind === 'theme' ? 'theme.json' : 'scenario.json';
}

/**
 * Загружает реестр, проверяет уникальность, хеши манифестов и совместимость
 * с версией движка. Несовместимый пак не загружается.
 */
export async function loadPackRegistry(
  file: string,
  engineVersion: string = ENGINE_VERSION,
): Promise<PackRegistry> {
  const raw = JSON.parse(await readFile(file, 'utf8')) as unknown;
  const parsed = PackRegistrySchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Некорректный реестр паков:\n${issues.join('\n')}`);
  }

  const ids = new Set<string>();
  const paths = new Set<string>();
  const base = dirname(resolve(file));

  for (const entry of parsed.data.entries) {
    if (ids.has(entry.id)) throw new Error(`Дублирующийся id пака: ${entry.id}`);
    if (paths.has(entry.path)) throw new Error(`Дублирующийся путь пака: ${entry.path}`);
    ids.add(entry.id);
    paths.add(entry.path);

    if (!isEngineCompatible(entry.engineRange, engineVersion)) {
      throw new Error(`Пак ${entry.id} несовместим с движком ${engineVersion}`);
    }

    const manifestPath = join(base, entry.path, manifestName(entry));
    const body = await readFile(manifestPath);
    if (sha256(body) !== entry.sha256) {
      throw new Error(`sha256 манифеста не совпадает: ${entry.id}`);
    }
  }

  return parsed.data;
}
