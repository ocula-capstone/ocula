import { useState } from 'react';
import { primaryButton } from '@/components/buttons';
import { EmptyState, ErrorState, Loading } from '@/components/EmptyState';
import { ListRow } from '@/components/ListRow';
import { ConfirmDialog } from '@/components/Modal';
import { MoreMenu, MoreMenuItem, MoreMenuSeparator } from '@/components/MoreMenu';
import { PageHeader } from '@/components/PageHeader';
import { Panel } from '@/components/Panel';
import { StatusBadge } from '@/components/Status';
import { SelfBookingModal } from '@/features/appointments/SelfBookingModal';
import { MAX_UPCOMING } from '@/features/appointments/rules';
import { useMyVisits, useVisitActions } from '@/features/appointments/useVisits';
import { formatWeekday } from '@/lib/dates';
import type { Appointment } from '@/types/clinic';

// The patient's own visits (GET /me/appointments), and where they book online. A new booking is
// Pending until the clinic confirms it. The server lets a patient hold MAX_UPCOMING pending or
// confirmed visits at once; at the limit the Book button explains why instead of opening.
export function MyAppointmentsPage() {
  const { upcoming, past: ended, isLoading, error, retry } = useMyVisits();
  // A visit being moved, or 'new' for a new booking.
  const [booking, setBooking] = useState<Appointment | 'new' | null>(null);
  const [cancelling, setCancelling] = useState<Appointment | null>(null);

  // The server sends upcoming soonest first and past latest first; cancelled ones stay hidden.
  const past = ended.filter((v) => v.status !== 'Cancelled');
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
        detail={`${formatWeekday(v.day)} · ${v.time} · ${v.doctor ?? 'Any doctor'}`}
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
      {error && upcoming.length + ended.length === 0 && (
        <ErrorState error={error} onRetry={retry} />
      )}
      {isLoading && <Loading>Loading your visits…</Loading>}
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
    <MoreMenu label={`More actions for ${visit.service}`}>
      <MoreMenuItem onClick={onReschedule}>Reschedule</MoreMenuItem>
      <MoreMenuSeparator />
      <MoreMenuItem danger onClick={onCancel}>
        Cancel visit
      </MoreMenuItem>
    </MoreMenu>
  );
}

// "Cancel this visit?": one confirm, since a cancel cannot be taken back. Mount it only for the
// visit being cancelled.
function CancelDialog({ visit, onClose }: { visit: Appointment; onClose: () => void }) {
  const { cancel } = useVisitActions({ cancelled: 'Your visit was cancelled' });
  return (
    <ConfirmDialog
      title="Cancel this visit?"
      description={`${visit.service}, ${formatWeekday(visit.day)} at ${visit.time}. To come another time, book again.`}
      keepLabel="Keep visit"
      confirmLabel="Cancel visit"
      onConfirm={() => {
        cancel(visit, 'patient');
        onClose();
      }}
      onClose={onClose}
    />
  );
}
