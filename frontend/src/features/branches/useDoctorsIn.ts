import { useMutation, useQuery } from '@tanstack/react-query';
import { errorMessage } from '@/api/client';
import {
  createScheduleChange,
  deleteScheduleChange,
  listScheduleChanges,
  type DoctorChange,
} from '@/api/scheduleChanges';
import { listSchedules, type DoctorHours } from '@/api/schedules';
import { allDoctors, doctorsIn } from '@/features/branches/rules';
import { useRefresh } from '@/lib/useRefresh';

// Who is in on a day: the weekly hours (kept under 'schedules') and that day's one-day changes
// (under 'schedule-changes'), per branch and for the whole clinic; and setting who is in. A change
// moves visits, so the visit lists refresh too.

const weekdayOf = (day: string) => new Date(`${day}T12:00:00+08:00`).getUTCDay();

// The day's weekly hours and changes at every branch.
export function useDay(day: string) {
  const hours = useQuery({
    queryKey: ['schedules', 'all', weekdayOf(day)],
    queryFn: () => listSchedules({ dayOfWeek: weekdayOf(day) }),
  });
  const changes = useQuery({
    queryKey: ['schedule-changes', day],
    queryFn: () => listScheduleChanges(day),
  });
  return {
    hours: hours.data ?? [],
    changes: changes.data ?? [],
    isLoading: hours.isPending || changes.isPending,
    error: hours.error ?? changes.error,
    retry: () => void Promise.all([hours.refetch(), changes.refetch()]),
  };
}

// One branch's doctors that day, with who is in instead.
export const branchDoctorsIn = (branchId: string, day: ReturnType<typeof useDay>) =>
  doctorsIn(
    day.hours.filter((h) => h.branch.id === branchId),
    day.changes.filter((c) => c.branch.id === branchId),
  );

// Every doctor who can be in (anyone with weekly hours).
export const useDoctors = () =>
  useQuery({
    queryKey: ['schedules', 'all'],
    queryFn: () => listSchedules(),
    select: allDoctors,
  }).data ?? [];

// What happened at each branch: moved (with how many visits) or refused (the server's reason).
export type BranchResult = { branch: string; moved?: number; refused?: string };

// Sets who is in on a day: first undoes that day's changes, then, when one doctor is away, moves
// their booked visits to the other at every branch the away doctor was scheduled. A branch the
// server refuses (the doctor in is busy then) is reported and left as it was; the rest still move.
export function useSetDoctorsIn() {
  const refresh = useRefresh('schedule-changes', 'appointments');
  return useMutation({
    mutationFn: async ({
      day,
      away,
      inDoctor,
      hours,
      changes,
      reason,
    }: {
      day: string;
      away: DoctorHours['optometrist'] | null;
      inDoctor: DoctorHours['optometrist'] | null;
      hours: DoctorHours[];
      changes: DoctorChange[];
      reason: string;
    }): Promise<BranchResult[]> => {
      for (const c of changes) await deleteScheduleChange(c.id);
      if (!away || !inDoctor) return [];
      const branches = [
        ...new Map(
          hours.filter((h) => h.optometrist.id === away.id).map((h) => [h.branch.id, h.branch]),
        ).values(),
      ];
      const results: BranchResult[] = [];
      for (const b of branches) {
        try {
          const c = await createScheduleChange({
            date: day,
            branchId: b.id,
            optometristId: inDoctor.id,
            replacesId: away.id,
            ...(reason && { reason }),
          });
          results.push({ branch: b.name, moved: c.movedAppointments });
        } catch (e) {
          results.push({ branch: b.name, refused: errorMessage(e) });
        }
      }
      return results;
    },
    onSettled: refresh,
  });
}
