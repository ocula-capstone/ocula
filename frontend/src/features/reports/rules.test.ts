import { describe, expect, it } from 'vitest';
import {
  changeWords,
  checkedWords,
  formatPercent,
  quantityWords,
  categoryTotals,
  discountRate,
  isQuietDay,
  percent,
  savesDayCheck,
} from '@/features/reports/rules';
import type { RevenueReport } from '@/types/clinic';

const item = (
  name: string,
  category: 'frame' | 'lens' | 'service',
  quantity: number,
  unitPrice: number,
) => ({
  productId: name,
  name,
  category,
  quantity,
  unitPrice,
  amount: quantity * unitPrice,
});

describe('revenue report rules', () => {
  it('totals each category, biggest first, with its share of gross sales', () => {
    const totals = categoryTotals(
      [
        item('Exam', 'service', 4, 200),
        item('Acetate', 'frame', 3, 800),
        item('Titan', 'frame', 2, 1200),
        item('Single vision', 'lens', 2, 900),
      ],
      13000,
    );
    expect(totals.map((t) => [t.label, t.quantity, t.amount, t.share])).toEqual([
      ['Frames', 5, 4800, 36.9],
      ['Lenses', 2, 1800, 13.8],
      ['Services', 4, 800, 6.2],
    ]);
    // The same product at two prices stays two rows inside its category.
    expect(totals[0].items.map((i) => i.name)).toEqual(['Acetate', 'Titan']);
  });

  it('puts the lines typed in Others (no product, no category) in their own group', () => {
    const typed = {
      productId: null,
      name: 'Frame repair: broken temple',
      category: null,
      quantity: 1,
      unitPrice: 350,
      amount: 350,
    };
    const totals = categoryTotals([item('Exam', 'service', 1, 200), typed], 550);
    expect(totals.map((t) => [t.label, t.amount])).toEqual([
      ['Others', 350],
      ['Services', 200],
    ]);
    expect(quantityWords(null, 1)).toBe('1');
  });

  it('works percentages in centavos, to one decimal, and 0 when there is nothing to divide', () => {
    expect(percent(5400, 13000)).toBe(41.5);
    expect(percent(0.1 + 0.2, 0.3)).toBe(100);
    expect(percent(500, 0)).toBe(0);
    expect(formatPercent(59.2)).toBe('59.2%');
    expect(formatPercent(100)).toBe('100%');
  });

  it('gives the discount rate against gross sales', () => {
    const sales = {
      gross: 13000,
      discounts: 500,
      net: 12500,
      orders: 10,
      cancelled: { count: 0, amount: 0 },
      refunds: { count: 0, amount: 0 },
    };
    expect(discountRate(sales)).toBe(3.8);
  });

  it('counts lenses in pairs', () => {
    expect(quantityWords('lens', 4)).toBe('4 pairs');
    expect(quantityWords('frame', 6)).toBe('6');
  });

  it('signs a change over the day both ways', () => {
    expect(changeWords(2700)).toBe('+₱2,700');
    expect(changeWords(-1500)).toBe('−₱1,500');
  });
});

describe('isQuietDay', () => {
  const day = (orders: number, collected: number, refunds: number, cancelled = 0) =>
    ({
      items: [],
      sales: {
        orders,
        cancelled: { count: cancelled, amount: cancelled * 100 },
        refunds: { count: refunds, amount: refunds * 100 },
      },
      collections: { count: collected, total: collected * 100 },
    }) as unknown as RevenueReport;
  it('is quiet only with no sales, cancellations, payments or refunds', () => {
    expect(isQuietDay(day(0, 0, 0))).toBe(true);
    expect(isQuietDay(day(1, 0, 0))).toBe(false);
    // A payment on an older balance, or a refund, still makes a report worth showing.
    expect(isQuietDay(day(0, 1, 0))).toBe(false);
    expect(isQuietDay(day(0, 0, 1))).toBe(false);
    // The server counts a cancellation on the day it happens.
    expect(isQuietDay(day(0, 0, 0, 1))).toBe(false);
  });
});

describe('checkedWords', () => {
  it('says who checked the day and when, Manila time, or that nobody has', () => {
    expect(checkedWords({ fullName: 'Sam Staff' }, '2026-12-14T13:05:00Z')).toBe(
      'Checked by Sam Staff, Dec 14, 9:05 PM',
    );
    expect(checkedWords(null, null)).toBe('Not checked yet');
  });
});

it('the admin and staff can save a day to check it; doctors only check a saved one', () => {
  expect(savesDayCheck('admin')).toBe(true);
  expect(savesDayCheck('staff')).toBe(true);
  expect(savesDayCheck('optometrist')).toBe(false);
  expect(savesDayCheck(undefined)).toBe(false);
});
