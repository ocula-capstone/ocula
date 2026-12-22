import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cancelAppointment,
  listAppointments,
  listMyAppointments,
  markAppointmentContacted,
  stepAppointment,
} from '@/api/appointments';

afterEach(() => vi.unstubAllGlobals());

const row = (extra = {}) => ({
  id: 'a-1',
  status: 'confirmed',
  // 17:45 in Manila on 25 Nov, still the morning of 25 Nov in UTC.
  startsAt: '2026-11-25T09:45:00.000Z',
  reason: null,
  notes: null,
  cancelledBy: null,
  cancelledAt: null,
  branch: { id: 'b-pasay', code: 'PASAY', name: 'MRB Optical Clinic Pasay' },
  optometrist: { id: 'o-1', fullName: 'Dr. Lim' },
  patient: { id: 'p-1', code: 'P-000001', fullName: 'Ana Reyes', phone: null, hasAccount: false },
  lastContactedAt: null,
  contactedBy: null,
  ...extra,
});

describe('appointments api', () => {
  it('lists a range and turns each row into what the screens draw', async () => {
    const fetch = vi.fn(async () => Response.json({ items: [row()], total: 1 }));
    vi.stubGlobal('fetch', fetch);
    const [visit] = await listAppointments({ from: '2026-11-25', to: '2026-11-26', branchId: 'b' });
    expect(String((fetch.mock.calls[0] as unknown[])[0])).toContain(
      'from=2026-11-25&to=2026-11-26',
    );
    expect(String((fetch.mock.calls[0] as unknown[])[0])).toContain('branchId=b');
    expect(visit).toEqual({
      id: 'a-1',
      patient: 'Ana Reyes',
      patientId: 'p-1',
      branch: 'PASAY',
      day: '2026-11-25',
      time: '5:45 PM',
      service: 'Eye exam',
      doctor: 'Dr. Lim',
      doctorId: 'o-1',
      status: 'Booked',
      hasAccount: false,
    });
  });

  it('files a visit near midnight under its Manila day, not the UTC one', async () => {
    const at = (id: string, startsAt: string) => row({ id, startsAt });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          items: [
            // 11:30 PM on 25 Nov in Manila, 15:30 UTC the same day.
            at('late', '2026-11-25T15:30:00.000Z'),
            // 00:30 on 26 Nov in Manila, still 25 Nov in UTC.
            at('early', '2026-11-25T16:30:00.000Z'),
          ],
          total: 2,
        }),
      ),
    );
    const visits = await listAppointments({ from: '2026-11-25', to: '2026-11-26' });
    expect(visits.map(({ id, day, time }) => ({ id, day, time }))).toEqual([
      { id: 'late', day: '2026-11-25', time: '11:30 PM' },
      { id: 'early', day: '2026-11-26', time: '12:30 AM' },
    ]);
  });

  it('keeps the To call details: phone, login, and the last call (Manila day)', async () => {
    const fetch = vi.fn(async () =>
      Response.json(
        row({
          patient: {
            id: 'p-1',
            code: 'P-000001',
            fullName: 'Ana Reyes',
            phone: '+639171234567',
            hasAccount: true,
          },
          // 00:30 on 26 Nov in Manila, still 25 Nov in UTC.
          lastContactedAt: '2026-11-25T16:30:00.000Z',
          contactedBy: { id: 'u-1', fullName: 'Rica Santos' },
        }),
      ),
    );
    vi.stubGlobal('fetch', fetch);
    expect(await markAppointmentContacted('a-1')).toMatchObject({
      phone: '+639171234567',
      hasAccount: true,
      lastContactedOn: '2026-11-26',
      contactedBy: 'Rica Santos',
    });
    expect(String((fetch.mock.calls[0] as unknown[])[0])).toContain('/appointments/a-1/contacted');
  });

  it('names every server status, and keeps who cancelled and when', async () => {
    const fetch = vi.fn(async () =>
      Response.json(
        row({
          status: 'cancelled',
          cancelledBy: 'patient',
          cancelledAt: '2026-11-24T16:30:00.000Z',
        }),
      ),
    );
    vi.stubGlobal('fetch', fetch);
    expect(await cancelAppointment('a-1', 'patient')).toMatchObject({
      status: 'Cancelled',
      cancelledBy: 'patient',
      cancelledOn: '2026-11-25',
    });
    expect((fetch.mock.calls[0] as unknown[])[1]).toMatchObject({
      method: 'POST',
      body: JSON.stringify({ cancelledBy: 'patient' }),
    });
  });

  it('posts a step to its own address; pending reads as Pending', async () => {
    const fetch = vi.fn(async () => Response.json(row({ status: 'pending' })));
    vi.stubGlobal('fetch', fetch);
    expect((await stepAppointment('a-1', 'confirm')).status).toBe('Pending');
    expect(String((fetch.mock.calls[0] as unknown[])[0])).toMatch(/\/appointments\/a-1\/confirm$/);
  });

  it('reads every page when the range holds more than one page of visits', async () => {
    const fetch = vi.fn(async (url: unknown) => {
      const page = Number(new URL(String(url), 'http://x').searchParams.get('page'));
      const items =
        page === 1
          ? Array.from({ length: 100 }, (_, i) => row({ id: `a-${i}` }))
          : [row({ id: 'a-last' })];
      return Response.json({ items, total: 101 });
    });
    vi.stubGlobal('fetch', fetch);
    const visits = await listAppointments({ from: '2026-11-25', to: '2026-12-01' });
    expect(visits).toHaveLength(101);
    expect(visits.at(-1)?.id).toBe('a-last');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("keeps the patient's visits as the server splits them: an ended visit today stays past", async () => {
    // The server decides by end time: this morning's visit, still confirmed, has ended.
    const ended = row({ id: 'a-ended', startsAt: '2026-11-25T01:00:00.000Z' });
    const later = row({ id: 'a-later', startsAt: '2026-11-27T01:00:00.000Z' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ upcoming: [later], past: [ended] })),
    );
    const { upcoming, past } = await listMyAppointments();
    expect(upcoming.map((v) => v.id)).toEqual(['a-later']);
    expect(past.map((v) => v.id)).toEqual(['a-ended']);
  });
});
