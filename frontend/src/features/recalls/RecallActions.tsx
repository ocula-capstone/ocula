import { MoreHorizontal } from 'lucide-react';
import { useState } from 'react';
import { dangerButton, outlineButton } from '@/components/buttons';
import { Modal } from '@/components/Modal';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { BookingStart } from '@/features/appointments/booking';
import { useRecallActions } from '@/features/recalls/useRecalls';
import { manilaToday } from '@/lib/dates';
import type { Recall } from '@/types/clinic';

// What staff do with an open recall, wherever it is listed (the call list, the patient record): Mark
// contacted, and a menu to book the visit (the server then closes the recall as booked) or dismiss it.
// `onBook` gets the booking to open: today, for this patient and the recall's reason.
export function RecallActions({
  recall,
  onBook,
}: {
  recall: Recall;
  onBook: (start: BookingStart) => void;
}) {
  const { contacted } = useRecallActions();
  const [dismissing, setDismissing] = useState(false);
  const item = 'min-h-11 px-3 text-sm';
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        aria-label={`Mark contacted, ${recall.patient}`}
        onClick={() => contacted(recall)}
        className={outlineButton}
      >
        Mark contacted
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`More actions for ${recall.patient}`}
          className="grid size-11 place-items-center rounded-[10px] text-subtle outline-none hover:bg-page hover:text-ink focus-visible:ring-2 focus-visible:ring-brand-link"
        >
          <MoreHorizontal aria-hidden className="size-5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48 p-1.5">
          <DropdownMenuItem
            className={item}
            onClick={() =>
              onBook({
                day: manilaToday(),
                patient: recall.patient,
                patientId: recall.patientId,
                service: recall.reason,
              })
            }
          >
            Book appointment
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className={item}
            variant="destructive"
            onClick={() => setDismissing(true)}
          >
            Dismiss
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {dismissing && <DismissDialog recall={recall} onClose={() => setDismissing(false)} />}
    </div>
  );
}

// "Dismiss this recall?" with an optional reason (moved away, sees another clinic…).
function DismissDialog({ recall, onClose }: { recall: Recall; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const { dismiss } = useRecallActions();
  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
      title="Dismiss this recall?"
      description={`${recall.patient} leaves the call list until their next exam.`}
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
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onClose} className={outlineButton}>
          Keep
        </button>
        <button
          type="button"
          onClick={() => {
            dismiss(recall, reason.trim());
            onClose();
          }}
          className={dangerButton}
        >
          Dismiss
        </button>
      </div>
    </Modal>
  );
}
