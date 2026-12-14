import { formatPeso } from '@/lib/money';
import type { PaymentMethod, ProductCategory } from '@/types/clinic';

// Document numbers as the schema comments show them: P-000123, OR-000123, JO-000123.
// Numbers past six digits are kept whole, never truncated.
export const formatDocNo = (prefix: 'P' | 'OR' | 'JO', n: number): string =>
  `${prefix}-${String(n).padStart(6, '0')}`;

// "1 day", "3 days", "1,248 patients": the count (with thousands commas) and the singular for one,
// else the plural (default: add "s").
export const plural = (n: number, one: string, many = `${one}s`): string =>
  `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

// How long ago, the way the desk says it: days under a week, then whole weeks ("5 days", "2
// weeks").
export const daysOrWeeks = (days: number): string =>
  days < 7 ? plural(days, 'day') : plural(Math.floor(days / 7), 'week');

// "Dr. Olivia Optometrist" -> "OO". The title is skipped so doctors do not all read "DO".
export const initials = (fullName: string): string =>
  fullName
    .replace(/^dr\.?\s+/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('');

// What is still owed at pickup (job orders, To call): "₱500.00 to pay", or "Paid".
export const owedWords = (balance = 0) => (balance ? `${formatPeso(balance)} to pay` : 'Paid');

// How money was paid or given back (Billing, the receipt and the revenue report).
export const METHOD: Record<PaymentMethod, string> = {
  cash: 'Cash',
  gcash: 'GCash',
  card: 'Card',
  salary_deduction: 'Salary deduction',
};

// A product category as the clinic says it (inventory, the revenue report).
export const CATEGORY_LABEL: Record<ProductCategory, string> = {
  frame: 'Frames',
  shades: 'Shades',
  lens: 'Lenses',
  contact_lens: 'Contact lenses',
  service: 'Services',
  solution: 'Solutions',
  accessory: 'Accessories',
};
