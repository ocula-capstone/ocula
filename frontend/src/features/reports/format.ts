import { formatPesoShort } from '@/lib/money';
import type { DiscountType, ProductCategory } from '@/types/clinic';

// How the revenue report says things.

export const CATEGORY_LABEL: Record<ProductCategory, string> = {
  frame: 'Frames',
  shades: 'Shades',
  lens: 'Lenses',
  contact_lens: 'Contact lenses',
  service: 'Services',
  solution: 'Solutions',
  accessory: 'Accessories',
};

// The printed report names each discount in full, with the rate the law gives (Billing's short
// "Senior" is for the desk); the amounts are whatever was given.
export const DISCOUNT_LINE: Record<DiscountType, string> = {
  senior: 'Senior citizen (20%)',
  pwd: 'PWD (20%)',
  promo: 'Promo',
  other: 'Other',
};

// "41.5%", and a plain "100%".
export const formatPercent = (n: number): string => (n === 100 ? '100%' : `${n.toFixed(1)}%`);

// "4 pairs" for lenses (sold in pairs), a plain count for the rest.
export const quantityWords = (category: ProductCategory, quantity: number): string =>
  category === 'lens' ? `${quantity} pairs` : String(quantity);

// A change over the day, signed: "+₱4,200", "−₱1,500".
export const changeWords = (amount: number): string =>
  `${amount < 0 ? '−' : '+'}${formatPesoShort(Math.abs(amount))}`;
