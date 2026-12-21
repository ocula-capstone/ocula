import type { Role } from '@/types/auth';
import { sumCentavos, toCentavos } from '@/lib/money';
import { CATEGORY_LABEL } from '@/lib/format';
import type { ProductCategory, RevenueReport } from '@/types/clinic';

// The revenue report's arithmetic: category totals, shares and rates, worked out from the server's
// items in centavos so they never pick up floating-point error.

type Item = RevenueReport['items'][number];

interface CategoryTotal {
  // null: the lines typed in Others (no product).
  category: ProductCategory | null;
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

// The day's items grouped by category, biggest amount first, each with its share of gross sales.
export function categoryTotals(items: Item[], gross: number): CategoryTotal[] {
  const groups = new Map<ProductCategory | null, Item[]>();
  for (const item of items) groups.set(item.category, [...(groups.get(item.category) ?? []), item]);
  return [...groups]
    .map(([category, rows]) => {
      const amount = sumCentavos(rows.map((r) => r.amount)) / 100;
      return {
        category,
        label: category ? CATEGORY_LABEL[category] : 'Others',
        quantity: rows.reduce((n, r) => n + r.quantity, 0),
        amount,
        share: percent(amount, gross),
        items: rows,
      };
    })
    .sort((a, b) => b.amount - a.amount);
}

// Nothing to report: no sales, no payments (on older balances too) and no refunds.
export const isQuietDay = (r: RevenueReport): boolean =>
  r.items.length === 0 &&
  r.sales.orders === 0 &&
  r.collections.count === 0 &&
  r.sales.refunds.count === 0;

// Discounts as a percentage of gross sales.
export const discountRate = (sales: RevenueReport['sales']): number =>
  percent(sales.discounts, sales.gross);

// The admin and staff can save a day to check it; a doctor only checks a day already saved.
export const savesDayCheck = (role: Role | undefined) => role === 'admin' || role === 'staff';
