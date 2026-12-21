import { afterEach, describe, expect, it, vi } from 'vitest';
import { listPatients } from '@/api/patients';

afterEach(() => vi.unstubAllGlobals());

const page = {
  items: [
    {
      id: 'uuid-1',
      code: 'P-000123',
      fullName: 'Ana Reyes',
      phone: '+639175550101',
      homeBranch: { id: 'b-pasay', code: 'PASAY', name: 'MRB Optical Clinic Pasay' },
      // 00:30 on 25 Nov in Manila, still 24 Nov in UTC.
      lastVisit: '2026-11-24T16:30:00.000Z',
      visitCount: 4,
      balance: 1250.5,
      nextRecall: null,
      company: { id: 'co-acme', name: 'Acme Corporation' },
    },
    {
      id: 'uuid-2',
      code: 'P-000124',
      fullName: 'New Walkin',
      phone: null,
      homeBranch: null,
      lastVisit: null,
      visitCount: 0,
      balance: 0,
      nextRecall: null,
      company: null,
    },
  ],
  total: 2,
  page: 1,
  pageSize: 50,
};

describe('listPatients', () => {
  it('sends only the filters that are set', async () => {
    const fetch = vi.fn(async () => Response.json(page));
    vi.stubGlobal('fetch', fetch);
    await listPatients({
      search: 'ana',
      homeBranchId: ['b-pasay', 'b-taguig'],
      lastVisit: '7d',
      status: ['overdue_recall', 'has_balance'],
      sort: 'next_recall',
      hasCompany: true,
      companyId: 'co-acme',
      page: 2,
      pageSize: 25,
    });
    const url = new URL(String((fetch.mock.calls[0] as unknown[])[0]), 'http://x');
    expect(url.pathname).toBe('/api/patients');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      page: '2',
      pageSize: '25',
      search: 'ana',
      homeBranchId: 'b-pasay,b-taguig',
      lastVisit: '7d',
      status: 'overdue_recall,has_balance',
      sort: 'next_recall',
      hasCompany: 'true',
      companyId: 'co-acme',
    });
    await listPatients({ page: 1, pageSize: 50 });
    const bare = new URL(String((fetch.mock.calls[1] as unknown[])[0]), 'http://x');
    expect(Object.fromEntries(bare.searchParams)).toEqual({ page: '1', pageSize: '50' });
  });

  it('maps each patient field as sent, with the last visit as a Manila day', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json(page)),
    );
    const { items, total } = await listPatients({ page: 1, pageSize: 50 });
    expect(total).toBe(2);
    expect(items[0]).toEqual({
      id: 'uuid-1',
      code: 'P-000123',
      name: 'Ana Reyes',
      phone: '+639175550101',
      lastVisit: '2026-11-25',
      nextRecall: null,
      branch: 'MRB Optical Clinic Pasay',
      balance: 1250.5,
      visits: 4,
      company: 'Acme Corporation',
    });
    expect(items[1]).toMatchObject({
      phone: null,
      lastVisit: null,
      branch: null,
      visits: 0,
      company: null,
    });
  });
});
