import { BookingModal } from '@/features/appointments/BookingModal';
import type { BookingPick, BookingStart } from '@/features/appointments/booking';
import { useSlotBooking } from '@/features/appointments/useBooking';
import { useBranch } from '@/features/branches/branchContext';
import { manilaToday } from '@/lib/dates';

// Staff or the admin booking or moving a visit, on the doctors' free times from the server
// (GET /appointments/slots), with a Doctor menu. It starts at the branch being worked in; someone
// who works at both (the admin, or staff at two branches) can pick the other branch. Saving books
// (POST) or moves (PATCH) it.
export function StaffBookingModal({
  start,
  onClose,
}: {
  start: BookingStart;
  onClose: () => void;
}) {
  const { branches } = useBranch();
  return (
    <BookingModal
      start={start}
      today={manilaToday()}
      branchChoices={branches.length > 1 ? branches : undefined}
      useSource={useBranchSlots}
      onClose={onClose}
    />
  );
}

// The free times at the branch picked (the branch being worked in until another is picked).
function useBranchSlots(start: BookingStart, pick: BookingPick) {
  const { branches, current } = useBranch();
  const branchId = branches.find((b) => b.code === pick.branch)?.id ?? current?.id;
  return useSlotBooking(branchId, start, pick);
}
