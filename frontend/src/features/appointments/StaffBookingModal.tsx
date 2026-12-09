import { BookingModal } from '@/features/appointments/BookingModal';
import type { BookingPick, BookingStart } from '@/features/appointments/booking';
import { useSlotBooking } from '@/features/appointments/useBooking';
import { useBranch } from '@/features/branches/branchContext';
import { manilaToday } from '@/lib/dates';

// Staff booking or moving a visit at the branch they work in, on the doctors' free times from the
// server (GET /appointments/slots), with a Doctor menu. Saving books (POST) or moves (PATCH) it.
export function StaffBookingModal({
  start,
  onClose,
}: {
  start: BookingStart;
  onClose: () => void;
}) {
  const { current } = useBranch();
  return (
    <BookingModal
      start={start}
      today={manilaToday()}
      description={current?.name}
      useSource={useBranchSlots}
      onClose={onClose}
    />
  );
}

function useBranchSlots(start: BookingStart, pick: BookingPick) {
  return useSlotBooking(useBranch().current?.id, start, pick);
}
