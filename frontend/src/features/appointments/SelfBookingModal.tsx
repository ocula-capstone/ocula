import { useQuery } from '@tanstack/react-query';
import { listBranches } from '@/api/branches';
import { BookingModal } from '@/features/appointments/BookingModal';
import type { BookingPick, BookingStart } from '@/features/appointments/booking';
import { useSlotBooking } from '@/features/appointments/useVisits';
import { useAuth } from '@/features/auth/auth-context';
import { manilaToday } from '@/lib/dates';
import type { Appointment } from '@/types/clinic';

const useBranches = () => useQuery({ queryKey: ['branches'], queryFn: listBranches }).data ?? [];

// A patient booking a new visit for themselves, or moving one of theirs (`visit`), on the server's
// free times at the branch they choose. The server saves a new booking as pending until the clinic
// confirms it.
export function SelfBookingModal({ visit, onClose }: { visit?: Appointment; onClose: () => void }) {
  const { user } = useAuth();
  const branches = useBranches();
  const today = manilaToday();
  // The window opens on the first branch, so it waits for the list (usually already loaded).
  if (branches.length === 0) return null;
  const patient = user?.fullName ?? '';
  // The server books the signed-in patient whatever id is sent; this one only fills the window.
  const patientId = user?.patientId ?? user?.id ?? '';
  const start: BookingStart = visit
    ? {
        day: visit.day,
        time: visit.time,
        patient,
        patientId,
        branch: visit.branch,
        service: visit.service,
        doctorId: visit.doctorId,
        rescheduleId: visit.id,
      }
    : { patient, patientId, day: today };
  return (
    <BookingModal
      self
      start={start}
      today={today}
      branchChoices={branches}
      description="The clinic will confirm your visit."
      useSource={usePickedBranchSlots}
      onClose={onClose}
    />
  );
}

// The free times at the branch picked in the window (the window works in branch codes).
function usePickedBranchSlots(start: BookingStart, pick: BookingPick) {
  const branchId = useBranches().find((b) => b.code === pick.branch)?.id;
  return useSlotBooking(branchId, start, pick);
}
