import { useState } from 'react';
import { outlineButton } from '@/components/buttons';
import { ConfirmDialog } from '@/components/Modal';
import { MoreMenu, MoreMenuItem, MoreMenuSeparator } from '@/components/MoreMenu';
import type { BookingStart } from '@/features/appointments/booking';
import { useRecallActions } from '@/features/recalls/useRecalls';
import { manilaToday } from '@/lib/dates';
import type { Recall } from '@/types/clinic';

// What staff do with an open recall, wherever it is listed (the call list, the patient record): Mark
// contacted, and a menu to book the visit (saving it closes the recall as booked) or dismiss it.
// `onBook` gets the booking to open: today, for this patient and the recall's reason.
export function RecallActions({
  recall,
  onBook,
}: {
  recall: Recall;
  onBook: (start: BookingStart) => void;
}) {
  const { contacted, isPending } = useRecallActions();
  const [dismissing, setDismissing] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        aria-label={`Mark contacted, ${recall.patient}`}
        disabled={isPending}
        onClick={() => contacted(recall)}
        className={outlineButton}
      >
        Mark contacted
      </button>
      <MoreMenu label={`More actions for ${recall.patient}`}>
        <MoreMenuItem
          onClick={() =>
            onBook({
              day: manilaToday(),
              patient: recall.patient,
              patientId: recall.patientId,
              service: recall.reason,
              recallId: recall.id,
            })
          }
        >
          Book appointment
        </MoreMenuItem>
        <MoreMenuSeparator />
        <MoreMenuItem danger onClick={() => setDismissing(true)}>
          Dismiss
        </MoreMenuItem>
      </MoreMenu>
      {dismissing && <DismissDialog recall={recall} onClose={() => setDismissing(false)} />}
    </div>
  );
}

// "Dismiss this recall?" with an optional reason (moved away, sees another clinic…).
function DismissDialog({ recall, onClose }: { recall: Recall; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const { dismiss } = useRecallActions();
  return (
    <ConfirmDialog
      title="Dismiss this recall?"
      description={`${recall.patient} leaves the call list until their next exam.`}
      confirmLabel="Dismiss"
      onConfirm={() => {
        dismiss(recall, reason.trim());
        onClose();
      }}
      onClose={onClose}
    >
      <label className="flex flex-col gap-2 text-sm font-semibold text-ink">
        Reason (optional)
        <input
          value={reason}
          maxLength={300}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Moved away, sees another clinic…"
          className="h-11 rounded-xl border border-field-border bg-surface px-3 text-sm font-normal text-ink outline-none focus-visible:ring-2 focus-visible:ring-brand-link"
        />
      </label>
    </ConfirmDialog>
  );
}
