import { sumCentavos, toCentavos } from '@/lib/money';
import type { ProductCategory, RevenueReport } from '@/types/clinic';

// The revenue report's arithmetic: category totals, shares and rates, worked out from the server's
// items in centavos so they never pick up floating-point error.

const CATEGORY_LABEL: Record<ProductCategory, string> = {
  frame: 'Frames',
  lens: 'Lenses',
  contact_lens: 'Contact lenses',
  service: 'Services',
  solution: 'Solutions',
  accessory: 'Accessories',
};

type Item = RevenueReport['items'][number];

export interface CategoryTotal {
  category: ProductCategory;
  label: string;
  quantity: number;
  amount: number;
  // Share of gross sales, in percent with one decimal.
  share: number;
  items: Item[];
}

// `part` as a percentage of `whole`, rounded to one decimal; 0 when there is no whole.
export function percent(part: number, whole: number): number {
  const of = toCentavos(whole);
  return of === 0 ? 0 : Math.round((toCentavos(part) * 1000) / of) / 10;
}

// "41.5%", and a plain "100%".
export const formatPercent = (n: number): string => (n === 100 ? '100%' : `${n.toFixed(1)}%`);

// The day's items grouped by category, biggest amount first, each with its share of gross sales.
export function categoryTotals(items: Item[], gross: number): CategoryTotal[] {
  const groups = new Map<ProductCategory, Item[]>();
  for (const item of items) groups.set(item.category, [...(groups.get(item.category) ?? []), item]);
  return [...groups]
    .map(([category, rows]) => {
      const amount = sumCentavos(rows.map((r) => r.amount)) / 100;
      return {
        category,
        label: CATEGORY_LABEL[category],
        quantity: rows.reduce((n, r) => n + r.quantity, 0),
        amount,
        share: percent(amount, gross),
        items: rows,
      };
    })
    .sort((a, b) => b.amount - a.amount);
}

// Discounts as a percentage of gross sales.
export const discountRate = (sales: RevenueReport['sales']): number =>
  percent(sales.discounts, sales.gross);

// "4 pairs" for lenses (sold in pairs), a plain count for the rest.
export const quantityWords = (category: ProductCategory, quantity: number): string =>
  category === 'lens' ? `${quantity} pairs` : String(quantity);
