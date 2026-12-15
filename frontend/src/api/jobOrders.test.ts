import { afterEach, describe, expect, it, vi } from 'vitest';
import { JOB_STAGES, listJobOrders } from '@/api/jobOrders';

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
