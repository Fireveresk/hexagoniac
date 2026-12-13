import { z } from 'zod';

export const InventoryItemSchema = z
  .object({
    itemKey: z.string().min(1),
    quantity: z.number().int().positive(),
    rarity: z.string().min(1),
  })
  .strict();

export type InventoryItem = z.infer<typeof InventoryItemSchema>;

export const EquipmentBonusSchema = z
  .object({
    attack: z.number().int().nonnegative(),
    defense: z.number().int().nonnegative(),
    speed: z.number().int().nonnegative(),
  })
  .strict();

export type EquipmentBonus = z.infer<typeof EquipmentBonusSchema>;

export const InventoryResultSchema = z
  .object({
    gold: z.number().int().nonnegative(),
    items: z.array(InventoryItemSchema).max(200),
    equipmentBonuses: z.record(z.string(), EquipmentBonusSchema).optional(),
  })
  .strict();

export type InventoryResult = z.infer<typeof InventoryResultSchema>;
