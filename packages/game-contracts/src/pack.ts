import { z } from 'zod';

import { SEMVER_PATTERN } from './protocol.js';

export const PackKindSchema = z.enum(['theme', 'scenario']);
export type PackKind = z.infer<typeof PackKindSchema>;

/** Относительный путь без выхода за пределы пака. */
export const PackAssetPathSchema = z
  .string()
  .min(1)
  .refine((path) => !path.startsWith('/') && !path.startsWith('\\') && !path.includes('..'), {
    message: 'Путь ассета должен быть относительным и не содержать ".."',
  })
  .refine((path) => !/^[a-zA-Z]+:/.test(path), {
    message: 'URL и абсолютные схемы запрещены: только относительные пути',
  });

export const PackAssetSchema = z
  .object({
    path: PackAssetPathSchema,
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    bytes: z.number().int().nonnegative(),
  })
  .strict();

export type PackAsset = z.infer<typeof PackAssetSchema>;

export const PackManifestSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{1,63}$/),
    kind: PackKindSchema,
    schemaVersion: z.string().regex(SEMVER_PATTERN),
    engineRange: z.string().min(1),
    assets: z.array(PackAssetSchema).max(1000),
  })
  .strict();

export type PackManifest = z.infer<typeof PackManifestSchema>;

/** Минимальный манифест темы: механика в теме запрещена по типу. */
export const ThemePackManifestSchema = PackManifestSchema.extend({
  kind: z.literal('theme'),
  locales: z.array(z.string().min(2).max(16)).min(1),
}).strict();

export type ThemePackManifest = z.infer<typeof ThemePackManifestSchema>;
