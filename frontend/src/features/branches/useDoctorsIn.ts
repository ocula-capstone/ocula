import { useMutation, useQuery } from '@tanstack/react-query';
import { ApiError, errorMessage } from '@/api/client';
import {
  createScheduleChange,
  deleteScheduleChange,
  listScheduleChanges,
} from '@/api/scheduleChanges';
import { listSchedules, type Doctor } from '@/api/schedules';
import { allDoctors, branchesOf } from '@/features/branches/rules';
import { dayToDate } from '@/lib/dates';
import { plural } from '@/lib/format';
import { useRefresh } from '@/lib/useRefresh';

// Who is in on a day: the weekly hours (kept under 'schedules') and that day's one-day changes
// (under 'schedule-changes') at every branch; and setting who is in. A change moves visits and free
// times, so the visit lists and the booking slots refresh too.

// The day's weekly hours and changes at every branch.
export function useDoctorsOn(day: string) {
  const weekday = dayToDate(day).getDay();
  const hours = useQuery({
    queryKey: ['schedules', 'all', weekday],
    queryFn: () => listSchedules({ dayOfWeek: weekday }),
  });
  const changes = useQuery({
    queryKey: ['schedule-changes', day],
    queryFn: () => listScheduleChanges(day),
  });
  return {
    day,
    hours: hours.data ?? [],
    changes: changes.data ?? [],
    isLoading: hours.isPending || changes.isPending,
    error: hours.error ?? changes.error,
    retry: () => void Promise.all([hours.refetch(), changes.refetch()]),
  };
}
export type DoctorsOn = ReturnType<typeof useDoctorsOn>;

// Every doctor who can be in (anyone with weekly hours).
export const useDoctors = () =>
  useQuery({
    queryKey: ['schedules', 'all'],
    queryFn: () => listSchedules(),
    select: allDoctors,
  }).data ?? [];

// What happened at one branch: its result line, and whether it went wrong.
type BranchResult = { branch: string; text: string; failed?: boolean };

// The server's reason in words: a refused field (e.g. the doctor is not assigned to that branch)
// says which, not "Please check the highlighted fields".
const reasonOf = (e: unknown) =>
  e instanceof ApiError && e.fields ? Object.values(e.fields).join(' ') : errorMessage(e);

// Sets who is in on a day. First the day's changes are undone, branch by branch; then, when one
// doctor is in alone, the other's booked visits move to them at each branch the other was
// scheduled. Every branch reports what happened. A branch whose undo is refused stops the move, so
// a day never ends half one way and half the other without saying so.
export function useSetDoctorsIn() {
  const refresh = useRefresh('schedule-changes', 'appointments', 'slots');
  return useMutation({
    mutationFn: async ({
      on,
      inDoctor,
      away,
      reason,
    }: {
      on: DoctorsOn;
      inDoctor: Doctor | null;
      away: Doctor | null;
      reason: string;
    }): Promise<BranchResult[]> => {
      const results: BranchResult[] = [];
      for (const c of on.changes) {
        try {
          await deleteScheduleChange(c.id);
          results.push({
            branch: c.branch.name,
            text: `back to ${c.replaces.fullName}; ${plural(c.movedAppointments, 'visit')} moved back`,
          });
        } catch (e) {
          results.push({ branch: c.branch.name, text: `not undone: ${reasonOf(e)}`, failed: true });
        }
      }
      if (!inDoctor || !away || results.some((r) => r.failed)) return results;
      for (const b of branchesOf(away, on.hours)) {
        try {
          const c = await createScheduleChange({
            date: on.day,
            branchId: b.id,
            optometristId: inDoctor.id,
            replacesId: away.id,
            ...(reason && { reason }),
          });
          results.push({ branch: b.name, text: `${plural(c.movedAppointments, 'visit')} moved` });
        } catch (e) {
          results.push({ branch: b.name, text: reasonOf(e), failed: true });
        }
      }
      return results;
    },
    onSettled: refresh,
  });
}
