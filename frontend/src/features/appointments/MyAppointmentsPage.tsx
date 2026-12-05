import { MoreHorizontal } from 'lucide-react';
import { useState } from 'react';
import { dangerButton, outlineButton, primaryButton } from '@/components/buttons';
import { EmptyState, ErrorState } from '@/components/EmptyState';
import { ListRow } from '@/components/ListRow';
import { Modal } from '@/components/Modal';
import { PageHeader } from '@/components/PageHeader';
import { Panel } from '@/components/Panel';
import { StatusBadge } from '@/components/Status';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SelfBookingModal } from '@/features/appointments/SelfBookingModal';
import { formatDay } from '@/features/appointments/days';
import { MAX_UPCOMING, upcomingOf } from '@/features/appointments/rules';
import { useMyVisits, useVisitActions } from '@/features/appointments/useVisits';
import { manilaToday } from '@/lib/dates';
import type { Appointment } from '@/types/clinic';

// The patient's own visits (GET /me/appointments), and where they book online. A new booking is
// Pending until the clinic confirms it. The server lets a patient hold MAX_UPCOMING pending or
// confirmed visits at once; at the limit the Book button explains why instead of opening.
export function MyAppointmentsPage() {
  const { visits, isLoading, error, retry } = useMyVisits();
  const today = manilaToday();
  // A visit being moved, or 'new' for a new booking.
  const [booking, setBooking] = useState<Appointment | 'new' | null>(null);
  const [cancelling, setCancelling] = useState<Appointment | null>(null);

  // The server sends upcoming soonest first, then past latest first; cancelled ones stay hidden.
  const upcoming = upcomingOf(visits, today);
  const past = visits.filter((v) => !upcoming.includes(v) && v.status !== 'Cancelled');
  const holding = upcoming.filter((v) => v.status === 'Pending' || v.status === 'Booked');
  const full = holding.length >= MAX_UPCOMING;

  // An upcoming visit shows Pending (waiting for the clinic) or a green Confirmed badge, with its
  // actions in a ⋯ menu; a past one just says what happened.
  const row = (v: Appointment, upcoming: boolean) => {
    const open = upcoming && holding.includes(v);
    return (
      <ListRow
        key={v.id}
        avatar={false}
        name={v.service}
        detail={`${formatDay(v.day)} · ${v.time} · ${v.doctor ?? 'Any doctor'}`}
        status={open ? undefined : v.status}
        action={
          open && (
            <>
              {v.status === 'Pending' ? (
                <StatusBadge tone="warning">Pending</StatusBadge>
              ) : (
                <StatusBadge tone="success">Confirmed</StatusBadge>
              )}
              <VisitMenu
                visit={v}
                onReschedule={() => setBooking(v)}
                onCancel={() => setCancelling(v)}
              />
            </>
          )
        }
      />
    );
  };

  return (
    <>
      <PageHeader
        title="My appointments"
        description="Your booked visits at MRB Optical Clinic"
        actions={
          <button
            type="button"
            onClick={() => !full && setBooking('new')}
            className={primaryButton}
          >
            Book an appointment
          </button>
        }
      />
      {full && (
        <p
          role="status"
          className="rounded-xl border border-warning-line bg-warning-soft px-4 py-3 text-sm font-medium text-warning-ink"
        >
          You have {MAX_UPCOMING} upcoming visits, the most you can hold at once. Cancel one, or
          come to your visit, to book another.
        </p>
      )}
      {error && visits.length === 0 && <ErrorState error={error} onRetry={retry} />}
      {!error && !isLoading && upcoming.length === 0 && past.length === 0 && (
        <EmptyState
          title="No visits yet"
          description="Book an appointment and pick a day and time. The clinic will confirm it."
        />
      )}
      {upcoming.length > 0 && (
        <Panel title="Upcoming" count={upcoming.length}>
          <ul>{upcoming.map((v) => row(v, true))}</ul>
        </Panel>
      )}
      {past.length > 0 && (
        <Panel title="Past" count={past.length}>
          <ul>{past.map((v) => row(v, false))}</ul>
        </Panel>
      )}
      {booking && (
        <SelfBookingModal
          visit={booking === 'new' ? undefined : booking}
          onClose={() => setBooking(null)}
        />
      )}
      {cancelling && <CancelDialog visit={cancelling} onClose={() => setCancelling(null)} />}
    </>
  );
}

// Reschedule, then Cancel set apart in red, as on the staff appointment rows.
function VisitMenu({
  visit,
  onReschedule,
  onCancel,
}: {
  visit: Appointment;
  onReschedule: () => void;
  onCancel: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`More actions for ${visit.service}`}
        className="grid size-11 place-items-center rounded-[10px] text-subtle outline-none hover:bg-page hover:text-ink focus-visible:ring-2 focus-visible:ring-brand-link"
      >
        <MoreHorizontal aria-hidden className="size-5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44 p-1.5">
        <DropdownMenuItem className="min-h-11 px-3 text-sm" onClick={onReschedule}>
          Reschedule
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="min-h-11 px-3 text-sm"
          variant="destructive"
          onClick={onCancel}
        >
          Cancel visit
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// "Cancel this visit?": one confirm, since a cancel cannot be taken back. Mount it only for the visit
// being cancelled.
function CancelDialog({ visit, onClose }: { visit: Appointment; onClose: () => void }) {
  const { cancel } = useVisitActions();
  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
      title="Cancel this visit?"
      description={`${visit.service}, ${formatDay(visit.day)} at ${visit.time}. To come another time, book again.`}
    >
      <div className="mt-2 flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onClose} className={outlineButton}>
          Keep visit
        </button>
        <button
          type="button"
          onClick={() => {
            cancel(visit, 'patient');
            onClose();
          }}
          className={dangerButton}
        >
          Cancel visit
        </button>
      </div>
    </Modal>
  );
}
