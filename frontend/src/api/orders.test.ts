import { afterEach, describe, expect, it, vi } from 'vitest';
import { getOrder, listBills, toOrder, JOB_STAGES, listJobOrders } from '@/api/orders';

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

afterEach(() => vi.unstubAllGlobals());

describe('job orders', () => {
  it('lists the board stages in the order the glasses move, without Cancelled', () => {
    expect(JOB_STAGES).toEqual(['Ordered', 'In lab', 'Ready', 'Picked up']);
  });

  it('lists job orders at a branch with their order, the balance and the last call', async () => {
    const fetch = vi.fn(async () =>
      Response.json({
        items: [
          {
            id: 'j1',
            code: 'JO-000012',
            status: 'ready',
            lastContactedAt: '2026-11-25T16:30:00Z', // Nov 26 in Manila
            contactedBy: { id: 'u1', fullName: 'Rica Santos' },
            order: { id: 'o34', code: 'OR-000034', balance: 500 },
            patient: { id: 'p1', fullName: 'Ana Reyes', phone: '+639170000001', hasAccount: false },
          },
          {
            id: 'j2',
            code: 'JO-000013',
            status: 'at_lab',
            lastContactedAt: null,
            contactedBy: null,
            order: { id: 'o35', code: 'OR-000035', balance: 0 },
            patient: { id: 'p2', fullName: 'Ben Cruz', phone: null, hasAccount: true },
          },
        ],
      }),
    );
    vi.stubGlobal('fetch', fetch);
    expect(await listJobOrders('ready', 'b-pasay')).toEqual([
      {
        id: 'j1',
        patient: 'Ana Reyes',
        patientId: 'p1',
        item: 'JO-000012',
        stage: 'Ready',
        balance: 500,
        hasAccount: false,
        lastContactedOn: '2026-11-26',
        contactedBy: 'Rica Santos',
        orderId: 'o34',
        phone: '+639170000001',
      },
      expect.objectContaining({ id: 'j2', stage: 'In lab', orderId: 'o35', balance: 0 }),
    ]);
    expect(String((fetch.mock.calls[0] as unknown[])[0])).toContain(
      '/job-orders?status=ready&pageSize=100&branchId=b-pasay',
    );
  });

  it('asks the server for the pickups since a day, last picked up first', async () => {
    const fetch = vi.fn(async () => Response.json({ items: [] }));
    vi.stubGlobal('fetch', fetch);
    await listJobOrders('released', 'b-pasay', '2026-11-20');
    expect(String((fetch.mock.calls[0] as unknown[])[0])).toContain(
      '/job-orders?status=released&pageSize=100&branchId=b-pasay&releasedFrom=2026-11-20&sort=releasedAt',
    );
  });
});
