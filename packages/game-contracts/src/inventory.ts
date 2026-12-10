import { z } from 'zod';

export const InventoryItemSchema = z
  .object({
    itemKey: z.string().min(1),
    quantity: z.number().int().positive(),
    rarity: z.string().min(1),
  })
  .strict();

export type InventoryItem = z.infer<typeof InventoryItemSchema>;

export const InventoryResultSchema = z
  .object({
    gold: z.number().int().nonnegative(),
    items: z.array(InventoryItemSchema).max(200),
  })
  .strict();

export type InventoryResult = z.infer<typeof InventoryResultSchema>;
