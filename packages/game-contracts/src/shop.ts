import { z } from 'zod';

import { WorldSnapshotSchema } from './world.js';

export const ShopItemKindSchema = z.enum(['equipment', 'consumable']);
export type ShopItemKind = z.infer<typeof ShopItemKindSchema>;

export const ShopItemSchema = z
  .object({
    itemKey: z.string().min(1),
    price: z.number().int().positive(),
    kind: ShopItemKindSchema,
  })
  .strict();

export type ShopItem = z.infer<typeof ShopItemSchema>;

export const ShopCatalogSchema = z
  .object({
    gold: z.number().int().nonnegative(),
    items: z.array(ShopItemSchema).max(50),
  })
  .strict();

export type ShopCatalog = z.infer<typeof ShopCatalogSchema>;

export const ShopBuyResultSchema = z
  .object({
    snapshot: WorldSnapshotSchema,
    itemKey: z.string().min(1),
    price: z.number().int().positive(),
    gold: z.number().int().nonnegative(),
  })
  .strict();

export type ShopBuyResult = z.infer<typeof ShopBuyResultSchema>;
