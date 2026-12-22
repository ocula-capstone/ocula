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

const PH_MOBILE = /^(?:\+63|0)?9\d{9}$/;

// A Philippine mobile number in its one standard form, +639XXXXXXXXX, or null when it is not one.
// Accepts a +63 or 0 prefix (or none) and spaces or dashes.
export function normalizePhone(value: unknown): string | null {
  const digits = (typeof value === 'string' ? value : '').replace(/[\s-]/g, '');
  return PH_MOBILE.test(digits) ? `+63${digits.slice(-10)}` : null;
}

// "+639175550101" -> "0917 555 0101", the way the desk reads a number. Anything else is left as is.
export function formatPhone(value: string): string {
  const normal = normalizePhone(value);
  if (!normal) return value;
  const d = `0${normal.slice(3)}`;
  return `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}`;
}

// "MRB Optical Clinic Pasay" -> { clinic: "MRB Optical Clinic", place: "Pasay" }.
// A name that does not follow that pattern has no parts.
function splitBranch(name: string): { clinic: string; place: string } | null {
  const match = /^(.+?\sClinic)\s+(\S+)$/.exec(name);
  return match ? { clinic: match[1], place: match[2] } : null;
}

// "MRB Optical Clinic Pasay" -> "Pasay": the place alone, for lists and filters.
export const branchPlace = (name: string): string => /(\S+)$/.exec(name)?.[1] ?? name;

// "PASAY" -> "Pasay": a branch code (as visits and exams carry it) read as its place.
export const codePlace = (code: string): string => code[0] + code.slice(1).toLowerCase();

// "MRB Optical · Pasay", short enough for the top bar.
export function shortBranchName(name: string): string {
  const parts = splitBranch(name);
  return parts ? `${parts.clinic.replace(/\s+Clinic$/, '')} · ${parts.place}` : name;
}

// The branch card at the bottom of the staff sidebar: the title "MRB Optical Clinic", the line
// "Pasay branch" and the mark "MR".
export function branchCardText(name: string): { mark: string; title: string; sub: string } {
  const mark = name.slice(0, 2).toUpperCase();
  const parts = splitBranch(name);
  return parts
    ? { mark, title: parts.clinic, sub: `${parts.place} branch` }
    : { mark, title: name, sub: '' };
}

// True when every word typed appears somewhere in the given parts (case does not matter). Spaces
// and dashes inside numbers do not matter either: "09175550101" finds "0917 555 0101".
export const matchesSearch = (query: string, ...parts: string[]): boolean => {
  const haystack = parts.join(' ').toLowerCase();
  const compact = haystack.replace(/[\s-]/g, '');
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word) || compact.includes(word.replace(/-/g, '')));
};

// The page buttons to show under a list: always the first and last page and the page you are on
// with one either side, with "…" for the pages in between (1 2 3 … 25).
// A gap of exactly one page shows that page instead of an ellipsis.
export function pageItems(current: number, total: number): (number | '…')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);

  // Three in a row around the current page, kept inside 1..total.
  const start = Math.max(1, Math.min(current - 1, total - 2));
  const wanted = [...new Set([1, start, start + 1, start + 2, total])];

  const items: (number | '…')[] = [];
  wanted.forEach((page, i) => {
    const gap = i === 0 ? 0 : page - wanted[i - 1] - 1;
    if (gap === 1) items.push(page - 1);
    else if (gap > 1) items.push('…');
    items.push(page);
  });
  return items;
}

// Which colour each status word gets, in one place for every screen. Unknown words are neutral.
export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'brand';

const STATUS_TONES: Record<string, StatusTone> = {
  Pending: 'warning',
  Waiting: 'warning',
  Confirmed: 'success',
  Completed: 'brand',
  Paid: 'success',
  'Exam done': 'success',
  'In stock': 'success',
  'Due today': 'warning',
  Unpaid: 'warning',
  'Needs review': 'warning',
  Low: 'warning',
  'In exam': 'info',
  Booked: 'neutral',
  Cancelled: 'neutral',
  'No-show': 'danger',
  Partial: 'info',
  Overdue: 'danger',
  'Out of stock': 'danger',
};

export const statusTone = (status: string): StatusTone => STATUS_TONES[status] ?? 'neutral';

// The tinted fill and ink of each tone, from the status tokens in index.css: shared by every status
// pill, so a colour changes in one place. Brand is the navy tint for what is closed and done.
export const TONE_FILL: Record<StatusTone, string> = {
  neutral: 'bg-neutral-soft text-ink',
  info: 'bg-info-soft text-info-ink',
  success: 'bg-success-soft text-success-ink',
  warning: 'bg-warning-soft text-warning-ink',
  danger: 'bg-danger-soft text-danger-ink',
  brand: 'bg-brand/10 text-ink',
};
