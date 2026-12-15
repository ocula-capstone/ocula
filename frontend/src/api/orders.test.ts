import { afterEach, describe, expect, it, vi } from 'vitest';
import { getOrder, listBills, toOrder } from '@/api/orders';

afterEach(() => vi.unstubAllGlobals());

describe('orders', () => {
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

  it('reads the discount type, lens options and refunds of an order, and asks for paid ones', async () => {
    const fetch = vi.fn(async () =>
      Response.json({
        id: 'o1',
        code: 'OR-000001',
        status: 'confirmed',
        createdAt: '2026-12-14T02:00:00Z',
        patient: { id: 'p1', fullName: 'Ana Reyes' },
        branch: { id: 'b-pasay' },
        items: [
          {
            product: { name: 'Single vision lens', category: 'lens' },
            quantity: 1,
            unitPrice: 1500,
            lineTotal: 1500,
            lensOptions: ['photochromic'],
          },
        ],
        subtotal: 1500,
        discount: 300,
        discountType: 'senior',
        discountReference: 'SC-1',
        total: 1200,
        amountPaid: 800,
        refunded: 200,
        balance: 400,
        jobOrder: null,
        payments: [
          {
            id: 'pay1',
            amount: 1000,
            method: 'salary_deduction',
            reference: 'EMP-9',
            paidAt: '2026-12-14T02:05:00Z',
          },
        ],
        refunds: [
          {
            id: 'r1',
            amount: 200,
            method: 'cash',
            reference: null,
            reason: 'Coating not available',
            refundedAt: '2026-12-14T03:00:00Z',
            refundedBy: { fullName: 'Rica Santos' },
          },
        ],
      }),
    );
    vi.stubGlobal('fetch', fetch);
    expect(await getOrder('o1')).toMatchObject({
      paid: 800,
      refunded: 200,
      discountType: 'senior',
      discountReference: 'SC-1',
      items: [{ name: 'Single vision lens', lensOptions: ['photochromic'] }],
      payments: [{ method: 'salary_deduction', reference: 'EMP-9' }],
      refunds: [
        { amount: 200, reason: 'Coating not available', day: '2026-12-14', by: 'Rica Santos' },
      ],
    });

    fetch.mockResolvedValueOnce(Response.json({ items: [] }));
    await listBills('b-pasay', { paid: true });
    expect(String((fetch.mock.calls.at(-1) as unknown[])[0])).toContain('paid=true');
  });
});
