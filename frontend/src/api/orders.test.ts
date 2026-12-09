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

  it('lists ready job orders at a branch with the balance and the last call', async () => {
    const fetch = vi.fn(async () =>
      Response.json({
        items: [
          {
            id: 'j1',
            code: 'JO-000012',
            status: 'ready',
            promisedDate: '2026-11-28',
            lastContactedAt: '2026-11-25T16:30:00Z', // Nov 26 in Manila
            contactedBy: { id: 'u1', fullName: 'Rica Santos' },
            order: { code: 'OR-000034', balance: 500 },
            patient: { id: 'p1', fullName: 'Ana Reyes', hasAccount: false },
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
        due: 'Nov 28',
        balance: 500,
        hasAccount: false,
        lastContactedOn: '2026-11-26',
        contactedBy: 'Rica Santos',
      },
    ]);
    expect(String((fetch.mock.calls[0] as unknown[])[0])).toContain(
      '/job-orders?status=ready&pageSize=100&branchId=b-pasay',
    );
  });
});
