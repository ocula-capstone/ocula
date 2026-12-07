import { MoreHorizontal } from 'lucide-react';
import { useState } from 'react';
import { CallLink } from '@/components/CallLink';
import { dangerButton, outlineButton } from '@/components/buttons';
import { EmptyState, ErrorState } from '@/components/EmptyState';
import { ListRow } from '@/components/ListRow';
import { Modal } from '@/components/Modal';
import { PageHeader } from '@/components/PageHeader';
import { Panel, PanelEmpty } from '@/components/Panel';
import { SearchBox } from '@/components/SearchBox';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { BookingStart } from '@/features/appointments/booking';
import { StaffBookingModal } from '@/features/appointments/StaffBookingModal';
import { dueWords, RECALL_GROUPS, recallGroup } from '@/features/recalls/format';
import { useRecallActions, useRecalls } from '@/features/recalls/useRecalls';
import { formatWeekday, manilaToday } from '@/lib/dates';
import type { Recall } from '@/types/clinic';

// The call list (GET /recalls): patients due for their yearly checkup, most urgent first. Staff call,
// mark them contacted, book their visit (the server then marks the recall booked) or dismiss it.
export function RecallsPage() {
  const [query, setQuery] = useState('');
  const { recalls, isLoading, error, retry } = useRecalls(query);
  const [booking, setBooking] = useState<BookingStart | null>(null);
  const [dismissing, setDismissing] = useState<Recall | null>(null);
  const { contacted } = useRecallActions();

  return (
    <>
      <PageHeader title="Recalls & follow-up" description="Patients due for their checkup" />
      <SearchBox label="Search name or phone" value={query} onChange={setQuery} />
      {error && recalls.length === 0 && <ErrorState error={error} onRetry={retry} />}
      {!error && !isLoading && recalls.length === 0 && (
        <EmptyState
          title={query ? 'No one matches' : 'No one to call'}
          description={
            query
              ? 'Try another name or phone number.'
              : 'Patients appear here when their checkup is due.'
          }
        />
      )}
      {recalls.length > 0 &&
        RECALL_GROUPS.map((group) => {
          const rows = recalls.filter((r) => recallGroup(r) === group);
          return (
            <Panel key={group} title={group} count={rows.length}>
              {rows.length === 0 ? (
                <PanelEmpty>No one in this group.</PanelEmpty>
              ) : (
                <ul>
                  {rows.map((r) => (
                    <ListRow
                      key={r.id}
                      name={r.patient}
                      detail={`${r.reason} · ${dueWords(r)}`}
                      meta={reached(r)}
                      action={
                        <div className="flex items-center gap-2">
                          {r.phone && <CallLink icon phone={r.phone} name={r.patient} />}
                          <button
                            type="button"
                            aria-label={`Mark contacted, ${r.patient}`}
                            onClick={() => contacted(r)}
                            className={outlineButton}
                          >
                            Mark contacted
                          </button>
                          <RecallMenu
                            recall={r}
                            onBook={() =>
                              setBooking({
                                day: manilaToday(),
                                patient: r.patient,
                                patientId: r.patientId,
                                service: r.reason,
                              })
                            }
                            onDismiss={() => setDismissing(r)}
                          />
                        </div>
                      }
                    />
                  ))}
                </ul>
              )}
            </Panel>
          );
        })}
      {booking && <StaffBookingModal start={booking} onClose={() => setBooking(null)} />}
      {dismissing && <DismissDialog recall={dismissing} onClose={() => setDismissing(null)} />}
    </>
  );
}

// Whether the patient was reached yet: called by staff (with the day), or told by the app.
function reached(r: Recall): string | undefined {
  if (r.lastContactedOn) return `Called ${formatWeekday(r.lastContactedOn)}`;
  if (r.state === 'notified' && r.hasAccount) return 'Notified in the app';
  return undefined;
}

// Book a visit (the server then closes the recall as booked), or dismiss it (in red, set apart).
function RecallMenu({
  recall,
  onBook,
  onDismiss,
}: {
  recall: Recall;
  onBook: () => void;
  onDismiss: () => void;
}) {
  const item = 'min-h-11 px-3 text-sm';
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`More actions for ${recall.patient}`}
        className="grid size-11 place-items-center rounded-[10px] text-subtle outline-none hover:bg-page hover:text-ink focus-visible:ring-2 focus-visible:ring-brand-link"
      >
        <MoreHorizontal aria-hidden className="size-5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48 p-1.5">
        <DropdownMenuItem className={item} onClick={onBook}>
          Book appointment
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem className={item} variant="destructive" onClick={onDismiss}>
          Dismiss
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// "Dismiss this recall?" with an optional reason (moved away, sees another clinic…). Mount it only
// for the recall being dismissed.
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
