import { describe, expect, it } from 'vitest';
import { JOB_STAGES, toOrder } from '@/api/orders';

describe('orders', () => {
  it('lists the board stages in the order the glasses move, without Cancelled', () => {
    expect(JOB_STAGES).toEqual(['Ordered', 'In lab', 'Ready', 'Picked up']);
  });

  it('turns a server order into the words and Manila day the screens show', () => {
    expect(
      toOrder({
        id: 'o1',
        code: 'ORD-0001',
        status: 'confirmed',
        createdAt: '2026-11-25T17:30:00Z', // Nov 26 in Manila
        total: 4500,
        amountPaid: 2000,
        balance: 2500,
        jobOrder: { status: 'at_lab' },
      }),
    ).toEqual({
      id: 'o1',
      code: 'ORD-0001',
      status: 'Confirmed',
      day: '2026-11-26',
      total: 4500,
      paid: 2000,
      balance: 2500,
      job: 'In lab',
    });
  });
});
