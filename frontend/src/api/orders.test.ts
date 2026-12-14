import { afterEach, describe, expect, it, vi } from 'vitest';
import { JOB_STAGES, listJobOrders, toOrder } from '@/api/orders';

afterEach(() => vi.unstubAllGlobals());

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

  it('lists job orders at a branch with their order, the balance and the last call', async () => {
    const fetch = vi.fn(async () =>
      Response.json({
        items: [
          {
            id: 'j1',
            code: 'JO-000012',
            status: 'ready',
            lab: 'Essilor Makati',
            notes: 'Lens: Photochromic',
            lastContactedAt: '2026-11-25T16:30:00Z', // Nov 26 in Manila
            contactedBy: { id: 'u1', fullName: 'Rica Santos' },
            order: { id: 'o34', code: 'OR-000034', balance: 500 },
            patient: { id: 'p1', fullName: 'Ana Reyes', phone: '+639170000001', hasAccount: false },
          },
          {
            id: 'j2',
            code: 'JO-000013',
            status: 'at_lab',
            lab: null,
            notes: null,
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
        item: 'JO-000012 · OR-000034',
        stage: 'Ready',
        balance: 500,
        hasAccount: false,
        lastContactedOn: '2026-11-26',
        contactedBy: 'Rica Santos',
        orderId: 'o34',
        lab: 'Essilor Makati',
        notes: 'Lens: Photochromic',
        phone: '+639170000001',
      },
      expect.objectContaining({ id: 'j2', stage: 'In lab', orderId: 'o35', balance: 0 }),
    ]);
    expect(String((fetch.mock.calls[0] as unknown[])[0])).toContain(
      '/job-orders?status=ready&pageSize=100&branchId=b-pasay',
    );
  });
});
