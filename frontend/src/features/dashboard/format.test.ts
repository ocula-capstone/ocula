import { describe, expect, it } from 'vitest';
import { greeting, greetingFor, greetingName, needsAttention } from '@/features/dashboard/format';
import type { Receipt, StockItem } from '@/types/clinic';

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

const stockItem = (over: Partial<StockItem>): StockItem => ({
  sku: 'LN-1',
  item: '1.56 blue-cut lenses',
  category: 'Lenses',
  qty: 4,
  min: 8,
  ...over,
});
const receipt = (over: Partial<Receipt>): Receipt => ({
  id: 'OR-1',
  patient: 'Grace Tan',
  items: 'Frames',
  amount: 3200,
  status: 'Unpaid',
  ageDays: 5,
  ...over,
});

describe('needsAttention', () => {
  it('lists low stock first, then the oldest unpaid balances', () => {
    const items = needsAttention({
      stock: [stockItem({})],
      receipts: [
        receipt({ id: 'OR-2', patient: 'Newer Payer', ageDays: 2 }),
        receipt({ id: 'OR-3', patient: 'Grace Tan', ageDays: 5 }),
      ],
    });
    expect(items.map((i) => [i.tone, i.title, i.detail])).toEqual([
      ['warning', 'Low stock: 1.56 blue-cut lenses', '4 left'],
      ['warning', 'Unpaid balance · Grace Tan', '₱3,200 · 5 days'],
      ['warning', 'Unpaid balance · Newer Payer', '₱3,200 · 2 days'],
    ]);
  });

  it('says out of stock when none is left, and skips healthy stock', () => {
    const items = needsAttention({
      stock: [stockItem({ qty: 0 }), stockItem({ sku: 'X', item: 'Fine item', qty: 50 })],
      receipts: [],
    });
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe('Out of stock: 1.56 blue-cut lenses');
    expect(items[0].detail).toBe('None left');
  });

  it('counts partly paid receipts as unpaid and ignores paid ones', () => {
    const items = needsAttention({
      stock: [],
      receipts: [receipt({ status: 'Partial' }), receipt({ id: 'OR-9', status: 'Paid' })],
    });
    expect(items.map((i) => i.title)).toEqual(['Unpaid balance · Grace Tan']);
  });

  it('shows one day as "1 day" and caps the list', () => {
    const many = Array.from({ length: 8 }, (_, i) =>
      receipt({ id: `OR-${i}`, patient: `P${i}`, ageDays: i === 0 ? 1 : 10 + i }),
    );
    const items = needsAttention({ stock: [], receipts: many });
    expect(items).toHaveLength(5);
    expect(needsAttention({ stock: [], receipts: [many[0]] })[0].detail).toBe('₱3,200 · 1 day');
  });

  it('is empty when nothing needs attention', () => {
    expect(needsAttention({ stock: [], receipts: [] })).toEqual([]);
  });
});
