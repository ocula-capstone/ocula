import { daysAgo, manilaHour } from '@/lib/dates';
import { plural } from '@/lib/format';
import { formatPesoShort, sumCentavos } from '@/lib/money';
import type { Appointment, Bill, Recall, StockRow } from '@/types/clinic';
import { stockLevel } from '@/features/inventory/rules';
import { recallGroup } from '@/features/recalls/format';

export function greeting(now: Date = new Date()): string {
  const hour = manilaHour(now);
  if (hour < 12) return 'Good morning';
  return hour < 18 ? 'Good afternoon' : 'Good evening';
}

// "Sam Staff" -> "Sam"; "Dr. Olivia Optometrist" -> "Dr. Optometrist".
export function greetingName(fullName: string): string {
  const words = fullName.trim().split(/\s+/);
  return /^dr\.?$/i.test(words[0]) ? `Dr. ${words[words.length - 1]}` : words[0];
}

// "Good evening, Sam" for a page title; just "Good evening" when the account has no name.
export function greetingFor(fullName: string, now: Date = new Date()): string {
  const name = greetingName(fullName);
  return name ? `${greeting(now)}, ${name}` : greeting(now);
}

interface AttentionItem {
  id: string;
  // danger: late work. warning: something to deal with soon.
  tone: 'danger' | 'warning';
  title: string;
  detail: string;
}

// What the front desk should look at today, most urgent first: stock at this branch that is low or
// gone, then the oldest orders still owed. Capped so the card stays short.
export function needsAttention(
  data: { stock: StockRow[]; bills: Bill[] },
  limit = 5,
  now: Date = new Date(),
): AttentionItem[] {
  const lowStock = data.stock
    .filter((s) => stockLevel(s.quantity, s.low) !== 'In stock')
    .map<AttentionItem>((s) => ({
      id: `stock-${s.productId}`,
      tone: 'warning',
      title: `${s.quantity === 0 ? 'Out of stock' : 'Low stock'}: ${s.name}`,
      detail: s.quantity === 0 ? 'None left' : `${s.quantity} left`,
    }));

  const unpaid = data.bills
    .filter((b) => b.balance > 0)
    .sort((a, b) => a.day.localeCompare(b.day))
    .map<AttentionItem>((b) => ({
      id: `bill-${b.id}`,
      tone: 'warning',
      title: `Unpaid balance · ${b.patient}`,
      detail: `${formatPesoShort(b.balance)} · ${plural(daysAgo(b.day, now), 'day')}`,
    }));

  return [...lowStock, ...unpaid].slice(0, limit);
}

// A number card's value: "…" while it loads, "—" when it could not load.
export const statValue = (q: { data?: number; isError: boolean }) =>
  q.isError ? '—' : q.data === undefined ? '…' : String(q.data);

// What is still owed on these orders, in pesos, and how many days the oldest has waited.
export const unpaidSummary = (bills: Bill[], now: Date = new Date()) => ({
  total: sumCentavos(bills.map((b) => b.balance)) / 100,
  oldest: Math.max(0, ...bills.map((b) => daysAgo(b.day, now))),
});

// The staff dashboard's counts: today's visits done and left and the next one booked, recalls due
// today, and what is still owed.
export function deskSummary(
  data: { visits: Appointment[]; recalls: Recall[]; bills: Bill[] },
  now: Date = new Date(),
) {
  const done = data.visits.filter((v) => v.status === 'Completed').length;
  return {
    done,
    left: data.visits.length - done,
    next: data.visits.find((v) => v.status === 'Booked'),
    dueToday: data.recalls.filter((r) => recallGroup(r) === 'Due today').length,
    ...unpaidSummary(data.bills, now),
  };
}

// A stat card's number: "…" while it loads, "—" when it could not be loaded.
export const cardValue = (q: { isLoading: boolean; error: unknown }, value: () => string) =>
  q.error ? '—' : q.isLoading ? '…' : value();
