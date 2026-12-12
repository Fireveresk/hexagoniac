import { isEquippable } from './equipment.js';

export interface ShopOffer {
  readonly itemKey: string;
  readonly price: number;
  readonly kind: 'equipment' | 'consumable';
}

/** Лавка: фиксированный каталог, цены в золоте. */
export const SHOP_OFFERS: readonly ShopOffer[] = [
  { itemKey: 'healing-herb', price: 15, kind: 'consumable' },
  { itemKey: 'greater-healing-herb', price: 30, kind: 'consumable' },
  { itemKey: 'iron-sword', price: 40, kind: 'equipment' },
  { itemKey: 'steel-sword', price: 90, kind: 'equipment' },
  { itemKey: 'elven-bow', price: 110, kind: 'equipment' },
  { itemKey: 'silver-dagger', price: 65, kind: 'equipment' },
  { itemKey: 'leather-armor', price: 35, kind: 'equipment' },
  { itemKey: 'chainmail', price: 80, kind: 'equipment' },
  { itemKey: 'tower-shield', price: 95, kind: 'equipment' },
];

export function shopCatalog(): readonly ShopOffer[] {
  return SHOP_OFFERS.map((offer) => ({
    ...offer,
    kind: isEquippable(offer.itemKey) ? 'equipment' : 'consumable',
  }));
}

export function shopPrice(itemKey: string): number | undefined {
  return SHOP_OFFERS.find((offer) => offer.itemKey === itemKey)?.price;
}
