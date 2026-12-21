import { describe, expect, it } from 'vitest';
import {
  cardValue,
  deskSummary,
  greeting,
  greetingFor,
  greetingName,
  needsAttention,
  statValue,
  unpaidSummary,
} from '@/features/dashboard/format';
import { addDays } from '@/lib/dates';
import type { Appointment, Bill, Recall, StockRow } from '@/types/clinic';

describe('greeting', () => {
  // Manila is UTC+8, so 01:00Z is 9 AM there and 06:00Z is 2 PM.
  it('follows the time of day in Manila', () => {
    expect(greeting(new Date('2026-11-25T01:00:00Z'))).toBe('Good morning');
    expect(greeting(new Date('2026-11-25T06:00:00Z'))).toBe('Good afternoon');
    expect(greeting(new Date('2026-11-25T11:00:00Z'))).toBe('Good evening');
  });

  it('uses the first name, or title and surname for doctors', () => {
    expect(greetingName('Sam Staff')).toBe('Sam');
    expect(greetingName('Dr. Olivia Optometrist')).toBe('Dr. Optometrist');
  });

  it('greets without a dangling comma when the name is missing', () => {
    expect(greetingFor('', new Date('2026-11-25T01:00:00Z'))).toBe('Good morning');
  });
});

// Noon in Manila on 26 Nov 2026; an order owed `ago` days is from that many days before.
const now = new Date('2026-11-26T04:00:00Z');
const stockRow = (over: Partial<StockRow>): StockRow => ({
  productId: 'FR-1',
  sku: 'FR-1',
  name: 'Metal frame, black',
  category: 'frame',
  price: 2500,
  branchId: 'b-pasay',
  quantity: 4,
  reorderLevel: 8,
  low: true,
  ...over,
});
const bill = (over: { id?: string; patient?: string; ago?: number; balance?: number }) =>
  ({
    id: over.id ?? 'o1',
    patient: over.patient ?? 'Grace Tan',
    day: addDays('2026-11-26', -(over.ago ?? 5)),
    balance: over.balance ?? 3200,
  }) as Bill;

describe('needsAttention', () => {
  it('lists low stock first, then the oldest unpaid balances', () => {
    const items = needsAttention(
      {
        stock: [stockRow({})],
        bills: [bill({ id: 'o2', patient: 'Newer Payer', ago: 2 }), bill({ id: 'o3' })],
      },
      5,
      now,
    );
    expect(items.map((i) => [i.tone, i.title, i.detail])).toEqual([
      ['warning', 'Low stock: Metal frame, black', '4 left'],
      ['warning', 'Unpaid balance · Grace Tan', '₱3,200 · 5 days'],
      ['warning', 'Unpaid balance · Newer Payer', '₱3,200 · 2 days'],
    ]);
  });

  it('says out of stock when none is left, and skips healthy stock', () => {
    const items = needsAttention({
      stock: [stockRow({ quantity: 0 }), stockRow({ productId: 'X', quantity: 50, low: false })],
      bills: [],
    });
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe('Out of stock: Metal frame, black');
    expect(items[0].detail).toBe('None left');
  });

  it('lists only orders with something still owed, at what is owed', () => {
    const items = needsAttention(
      {
        stock: [],
        bills: [bill({ balance: 1625 }), bill({ id: 'o9', patient: 'Paid', balance: 0 })],
      },
      5,
      now,
    );
    expect(items.map((i) => i.detail)).toEqual(['₱1,625 · 5 days']);
  });

  it('shows one day as "1 day" and caps the list', () => {
    const many = Array.from({ length: 8 }, (_, i) =>
      bill({ id: `o${i}`, patient: `P${i}`, ago: i === 0 ? 1 : 10 + i }),
    );
    expect(needsAttention({ stock: [], bills: many }, 5, now)).toHaveLength(5);
    expect(needsAttention({ stock: [], bills: [many[0]] }, 5, now)[0].detail).toBe(
      '₱3,200 · 1 day',
    );
  });

  it('is empty when nothing needs attention', () => {
    expect(needsAttention({ stock: [], bills: [] })).toEqual([]);
  });
});

describe('statValue', () => {
  it('shows … while loading, — when it failed, else the number', () => {
    expect(statValue({ isError: false })).toBe('…');
    expect(statValue({ isError: true })).toBe('—');
    expect(statValue({ data: 0, isError: false })).toBe('0');
  });
});

describe('unpaidSummary', () => {
  it('adds what is still owed to the centavo and finds the oldest', () => {
    const owed = [bill({ balance: 0.1, ago: 2 }), bill({ id: 'o2', balance: 0.2, ago: 7 })];
    expect(unpaidSummary(owed, now)).toEqual({ total: 0.3, oldest: 7 });
    expect(unpaidSummary([], now)).toEqual({ total: 0, oldest: 0 });
  });
});

describe('cardValue', () => {
  it('shows … while loading, — when it failed, else the number', () => {
    expect(cardValue({ isLoading: true, error: null }, () => '3')).toBe('…');
    expect(cardValue({ isLoading: false, error: new Error('x') }, () => '3')).toBe('—');
    expect(cardValue({ isLoading: false, error: null }, () => '3')).toBe('3');
  });
});

describe('deskSummary', () => {
  it('counts the visits done and left, the next booked, recalls due today and what is owed', () => {
    const visits = [
      { id: 'v1', status: 'Completed' },
      { id: 'v2', status: 'In exam' },
      { id: 'v3', status: 'Booked' },
      { id: 'v4', status: 'Booked' },
    ] as Appointment[];
    const recalls = [-2, 0, 0, 3].map((daysOverdue) => ({ daysOverdue }) as Recall);
    expect(deskSummary({ visits, recalls, bills: [bill({ balance: 100, ago: 4 })] }, now)).toEqual({
      done: 1,
      left: 3,
      next: visits[2],
      dueToday: 2,
      total: 100,
      oldest: 4,
    });
  });
});
