import { useState } from 'react';
import { BookingModal } from '@/features/appointments/BookingModal';
import type { BookingPick, BookingSource, BookingStart } from '@/features/appointments/booking';
import { failure, useSaveVisit, useSlotTimes } from '@/features/appointments/useVisits';
import { useBranch } from '@/features/branches/branch-context';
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
      useSource={useServerSlots}
      onClose={onClose}
    />
  );
}

// The server's free times for one doctor or any doctor; a visit being moved starts on its own
// doctor. Days before today cannot be picked.
function useServerSlots(start: BookingStart, pick: BookingPick): BookingSource {
  const { current } = useBranch();
  const [doctorId, setDoctorId] = useState<string | null>(start.doctorId ?? null);
  const slots = useSlotTimes(current?.id, pick.day, doctorId, pick.time);
  const saving = useSaveVisit();
  return {
    times: slots.times,
    conflict: Boolean(pick.time && !slots.isLoading && !slots.chosen),
    notice: slots.notice,
    isDisabled: (d) => d < pick.today,
    doctors: slots.doctors,
    doctorId: slots.doctor,
    onDoctor: setDoctorId,
    // Once saved, the doctor the server gave the visit (the slot itself is no longer free).
    who: saving.data?.doctor ?? slots.chosen?.doctor ?? null,
    saving: saving.isPending,
    save: async (patient, service) => {
      const slot = slots.chosen;
      if (!patient.id || !current || !slot) return 'Pick a time to continue.';
      try {
        await saving.mutateAsync({
          rescheduleId: start.rescheduleId,
          patientId: patient.id,
          branchId: current.id,
          startsAt: slot.startsAt,
          optometristId: slot.doctorId,
          reason: service,
        });
        return null;
      } catch (e) {
        return failure(e);
      }
    },
    reset: saving.reset,
  };
}
