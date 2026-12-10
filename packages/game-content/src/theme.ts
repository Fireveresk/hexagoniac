import { PackAssetPathSchema, PackManifestSchema } from '@hexrealms/game-contracts';
import { z } from 'zod';

export const ColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const ThemeTokensSchema = z
  .object({
    colors: z.record(z.string(), ColorSchema),
    typography: z.object({ fontFamily: z.string().min(1) }).strict(),
    radii: z.record(z.string(), z.string().min(1)),
    fog: z
      .object({
        unknown: ColorSchema,
        explored: ColorSchema,
        visible: ColorSchema,
      })
      .strict(),
    terrain: z.record(z.enum(['plains', 'forest', 'hills', 'water', 'mountain']), ColorSchema),
  })
  .strict();

export const ThemePackSchema = PackManifestSchema.extend({
  kind: z.literal('theme'),
  tokens: ThemeTokensSchema,
  sprites: z.object({ manifest: PackAssetPathSchema }).strict(),
  fonts: z
    .array(z.object({ family: z.string().min(1), path: PackAssetPathSchema }).strict())
    .default([]),
  locales: z.array(z.enum(['ru', 'en'])).min(1),
}).strict();

export type ThemePack = z.infer<typeof ThemePackSchema>;
export type ThemeTokens = z.infer<typeof ThemeTokensSchema>;

/**
 * Ключи, которые не имеют права появляться в теме: они меняют механику,
 * а тема обязана влиять только на представление (ADR-0009).
 */
export const FORBIDDEN_MECHANIC_KEYS = [
  'damage',
  'hp',
  'maxhp',
  'health',
  'cost',
  'movementcost',
  'xp',
  'gold',
  'loot',
  'difficulty',
  'initiative',
  'chance',
] as const;

const FORBIDDEN = new Set<string>(FORBIDDEN_MECHANIC_KEYS);

export function findForbiddenMechanicKeys(value: unknown, path = ''): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((item, index) => findForbiddenMechanicKeys(item, `${path}[${index}]`));
  }
  if (value !== null && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) => {
      const childPath = path ? `${path}.${key}` : key;
      const hits = FORBIDDEN.has(key.toLowerCase()) ? [childPath] : [];
      return [...hits, ...findForbiddenMechanicKeys(child, childPath)];
    });
  }
  return [];
}

/**
 * Валидирует тему: схема strict, затем запрет механики.
 * Тема не может содержать ни одного игрового числа или ключа механики.
 */
export function validateThemePack(input: unknown): ThemePack {
  const parsed = ThemePackSchema.safeParse(input);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Некорректная тема:\n${issues.join('\n')}`);
  }
  const forbidden = findForbiddenMechanicKeys(parsed.data);
  if (forbidden.length > 0) {
    throw new Error(`Тема не может содержать механику: ${forbidden.join(', ')}`);
  }
  return parsed.data;
}
