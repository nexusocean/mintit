import type { Chain } from '@mintit/types';
import { fromAtomic } from '@/src/utils';

export interface CategoryRow {
  id: string;
  name: string;
  itemCount: number;
  createdAt: string;
}

export interface ItemRow {
  id: string;
  name: string;
  description: string | null;
  priceFiat: number | null;
  fiatCurrency: string;
  priceAtomic: string | null;
  chain: Chain | null;
  assetDecimals: number | null;
  category: { id: string; name: string } | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export const categoriesKey = ['admin', 'categories'] as const;
export const itemsKey = ['admin', 'items'] as const;

/** "19.99 USD" or "0.05 XMR", in whichever unit the item is priced. */
export function formatPrice(item: ItemRow): string {
  if (item.priceAtomic && item.chain && item.assetDecimals !== null) {
    return `${fromAtomic(item.priceAtomic, item.assetDecimals)} ${item.chain.toUpperCase()}`;
  }
  return `${(item.priceFiat ?? 0).toFixed(2)} ${item.fiatCurrency}`;
}
