import { z } from 'zod';

/** Аксиальная координата гекса. */
export const HexCoordSchema = z
  .object({
    q: z.number().int(),
    r: z.number().int(),
  })
  .strict();

export type HexCoord = z.infer<typeof HexCoordSchema>;

/** Каноническая строка координаты: "q,r". */
export const HEX_KEY_PATTERN = /^-?\d+,-?\d+$/;
export const HexKeySchema = z.string().regex(HEX_KEY_PATTERN);

export type HexKey = z.infer<typeof HexKeySchema>;

export function toHexKey(coord: HexCoord): HexKey {
  return `${coord.q},${coord.r}`;
}

export function fromHexKey(key: string): HexCoord {
  const valid = HexKeySchema.safeParse(key);
  if (!valid.success) {
    throw new Error(`Некорректный ключ гекса: ${key}`);
  }
  const [q, r] = key.split(',');
  return { q: Number(q), r: Number(r) };
}
