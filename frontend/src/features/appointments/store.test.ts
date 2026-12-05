import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/mocks/samples', () => ({
  agenda: [
    {
      id: 'a1',
      patient: 'Ana Reyes',
      branch: 'PASAY',
      day: '2026-11-26',
      time: '6:30 PM',
      service: 'Eye exam',
      doctor: null,
      status: 'Booked',
    },
    {
      id: 'a2',
      patient: 'Rosa Villanueva',
      branch: 'PASAY',
      day: '2026-11-26',
      time: '8:00 AM',
      service: 'Eye exam',
      doctor: null,
      status: 'Completed',
    },
  ],
  openSlots: [{ id: 's1', branch: 'PASAY', day: '2026-11-26', time: '7:45 PM', minutes: 30 }],
}));

const load = async () => {
  vi.resetModules();
  const store = await import('@/features/appointments/store');
  const toast = await import('@/lib/undoToast');
  return { store, toast };
};

describe('appointments store', () => {
  beforeEach(() => vi.useFakeTimers());

  // The staff steps (check in, complete, no-show) now go to the server: see useVisits.ts and the
  // fake server's tests. This store keeps only the patient side until it switches too.
  it('cancels only a visit still to come (Pending or Booked), never a finished one', async () => {
    const { store } = await load();
    const { renderHook, act } = await import('@testing-library/react');
    const { result } = renderHook(() => store.useAppointments());
    act(() => store.cancelVisit('a2', 'clinic'));
    expect(result.current.visits[1].status).toBe('Completed');
    act(() => store.cancelVisit('a1', 'clinic'));
    expect(result.current.visits[0].status).toBe('Cancelled');
  });

  it('Undo on a cancel refuses when a visit booked meanwhile overlaps that time', async () => {
    const { store, toast } = await load();
    const { renderHook, act } = await import('@testing-library/react');
    const { result } = renderHook(() => store.useAppointments());
    act(() => store.cancelVisit('a1', 'clinic'));
    const undo = toast.currentToast()!.undo!;
    // 6:45 PM overlaps the cancelled 6:30 PM visit without starting at the same minute.
    act(() => {
      store.saveBooking({
        patient: 'Ben Cruz',
        branch: 'PASAY',
        service: 'Eye exam',
        doctor: null,
        day: '2026-11-26',
        time: '6:45 PM',
      });
    });
    act(() => undo());
    expect(result.current.visits[0].status).toBe('Cancelled');
    expect(toast.currentToast()!.message).toMatch(/booked in the meantime/);
  });

  it('Undo on a cancel puts the visit back at its time and takes the slot again', async () => {
    const { store, toast } = await load();
    const { renderHook, act } = await import('@testing-library/react');
    const { result } = renderHook(() => store.useAppointments());
    act(() => store.cancelVisit('a1', 'patient'));
    expect(toast.currentToast()?.undo).toBeTypeOf('function');
    act(() => toast.currentToast()!.undo!());
    const visit = result.current.visits.find((v) => v.id === 'a1')!;
    expect(visit.status).toBe('Booked');
    expect(visit.cancelledBy).toBeUndefined();
    expect(result.current.slots.some((s) => s.day === '2026-11-26' && s.time === '6:30 PM')).toBe(
      false,
    );
  });

  it('Undo on a cancel refuses when someone booked that time meanwhile', async () => {
    const { store, toast } = await load();
    const { renderHook, act } = await import('@testing-library/react');
    const { result } = renderHook(() => store.useAppointments());
    act(() => store.cancelVisit('a1', 'patient'));
    const undo = toast.currentToast()!.undo!;
    act(() => {
      store.saveBooking({
        patient: 'Paolo',
        branch: 'PASAY',
        service: 'Eye exam',
        doctor: null,
        day: '2026-11-26',
        time: '6:30 PM',
      });
    });
    act(() => undo());
    expect(result.current.visits.find((v) => v.id === 'a1')!.status).toBe('Cancelled');
    expect(toast.currentToast()?.message).toMatch(/booked in the meantime/);
  });

  it('frees the slot on cancel and refuses a double booking', async () => {
    const { store } = await load();
    const { renderHook, act } = await import('@testing-library/react');
    const { result } = renderHook(() => store.useAppointments());
    act(() => store.cancelVisit('a1', 'patient'));
    expect(result.current.visits[0].status).toBe('Cancelled');
    expect(result.current.slots.some((s) => s.time === '6:30 PM')).toBe(true);
    const input = {
      patient: 'Paolo',
      branch: 'PASAY',
      service: 'Eye exam',
      doctor: null,
      day: '2026-11-26',
      time: '7:45 PM',
    };
    act(() => void store.saveBooking(input));
    expect(result.current.slots.some((s) => s.time === '7:45 PM')).toBe(false);
    expect(store.saveBooking({ ...input, patient: 'Rosa' })).toBeNull();
  });

  it('moves a visit to a new time, freeing its old one', async () => {
    const { store } = await load();
    const { renderHook, act } = await import('@testing-library/react');
    const { result } = renderHook(() => store.useAppointments());
    const move = {
      patient: 'Ana Reyes',
      branch: 'PASAY',
      service: 'Eye exam',
      doctor: null,
      day: '2026-11-26',
      time: '7:45 PM',
    };
    act(() => void store.saveBooking(move, 'a1'));
    expect(result.current.visits).toHaveLength(2);
    expect(result.current.visits[0].time).toBe('7:45 PM');
    expect(result.current.slots.map((x) => x.time)).toEqual(['6:30 PM']);
  });

  it('does not let a new booking take a time another visit already has', async () => {
    const { store } = await load();
    const clash = {
      patient: 'Paolo',
      branch: 'PASAY',
      service: 'Eye exam',
      doctor: null,
      day: '2026-11-26',
      time: '6:30 PM',
    };
    expect(store.saveBooking(clash)).toBeNull();
  });

  it('records who cancelled and when', async () => {
    const { store } = await load();
    const { renderHook, act } = await import('@testing-library/react');
    vi.setSystemTime(new Date('2026-11-25T04:00:00Z'));
    const { result } = renderHook(() => store.useAppointments());
    act(() => store.cancelVisit('a1', 'clinic'));
    expect(result.current.visits[0]).toMatchObject({
      status: 'Cancelled',
      cancelledBy: 'clinic',
      cancelledOn: '2026-11-25',
    });
  });

  it('does not open a slot when a reschedule keeps the same time (only the doctor changes)', async () => {
    const { store } = await load();
    const { renderHook, act } = await import('@testing-library/react');
    const { result } = renderHook(() => store.useAppointments());
    const before = result.current.slots.length;
    act(
      () =>
        void store.saveBooking(
          {
            patient: 'Ana Reyes',
            branch: 'PASAY',
            service: 'Eye exam',
            doctor: 'Dr. Jun Bueza',
            day: '2026-11-26',
            time: '6:30 PM',
          },
          'a1',
        ),
    );
    expect(result.current.visits[0].doctor).toBe('Dr. Jun Bueza');
    expect(result.current.slots).toHaveLength(before);
    expect(result.current.slots.some((x) => x.time === '6:30 PM')).toBe(false);
  });

  it('never leaves two open slots with the same id or time, however often a visit moves and cancels', async () => {
    const { store } = await load();
    const { renderHook, act } = await import('@testing-library/react');
    const { result } = renderHook(() => store.useAppointments());
    const move = (time: string) =>
      act(
        () =>
          void store.saveBooking(
            {
              patient: 'Ana Reyes',
              branch: 'PASAY',
              service: 'Eye exam',
              doctor: null,
              day: '2026-11-26',
              time,
            },
            'a1',
          ),
      );
    move('9:00 AM');
    move('9:30 AM');
    act(() => store.cancelVisit('a1', 'patient'));
    act(() => store.cancelVisit('a1', 'patient'));
    const ids = result.current.slots.map((x) => x.id);
    const times = result.current.slots.map((x) => `${x.day} ${x.time}`);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(times).size).toBe(times.length);
  });

  it('does not open a second slot when a cancelled visit is moved', async () => {
    const { store } = await load();
    const { renderHook, act } = await import('@testing-library/react');
    const { result } = renderHook(() => store.useAppointments());
    act(() => store.cancelVisit('a1', 'clinic'));
    const slotsAfterCancel = result.current.slots.filter((x) => x.time === '6:30 PM').length;
    act(
      () =>
        void store.saveBooking(
          {
            patient: 'Ana Reyes',
            branch: 'PASAY',
            service: 'Eye exam',
            doctor: null,
            day: '2026-11-26',
            time: '9:00 AM',
          },
          'a1',
        ),
    );
    expect(slotsAfterCancel).toBe(1);
    expect(result.current.slots.filter((x) => x.time === '6:30 PM')).toHaveLength(1);
  });
});
