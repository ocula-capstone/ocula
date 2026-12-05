import { MoreHorizontal } from 'lucide-react';
import { useState } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { ListRow } from '@/components/ListRow';
import { primaryButton } from '@/components/buttons';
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
import { formatDay, minutesOf } from '@/features/appointments/days';
import { MAX_UPCOMING, upcomingFor } from '@/features/appointments/rules';
import { cancelVisit, useAppointments } from '@/features/appointments/store';
import { useAuth } from '@/features/auth/auth-context';
import { manilaToday } from '@/lib/dates';
import type { Appointment } from '@/types/clinic';

// The patient's own visits, and where they book online. A visit is confirmed the moment it is
// booked. To limit what a fake account can tie up, a patient holds at most MAX_UPCOMING upcoming
// visits at a time; at the limit the Book button explains why instead of opening.
export function MyAppointmentsPage() {
  const { user } = useAuth();
  const { visits } = useAppointments();
  const today = manilaToday();
  // A visit being moved, or 'new' for a new booking.
  const [booking, setBooking] = useState<Appointment | 'new' | null>(null);
  // Visits are matched on the record id, never the name: two patients can share a name.
  const patientId = user?.patientId ?? user?.id ?? '';

  const mine = visits.filter((v) => v.patientId === patientId && v.status !== 'Cancelled');
  const upcoming = upcomingFor(visits, patientId, today).sort(
    (a, b) => a.day.localeCompare(b.day) || minutesOf(a.time) - minutesOf(b.time),
  );
  const past = mine.filter((v) => !upcoming.includes(v)).sort((a, b) => b.day.localeCompare(a.day));
  const full = upcoming.length >= MAX_UPCOMING;

  // An upcoming visit shows a green Confirmed badge with its actions in a ⋯ menu; a past one just
  // says what happened.
  const row = (v: Appointment, upcoming: boolean) => {
    const open = upcoming && v.status === 'Booked';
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
              <StatusBadge tone="success">Confirmed</StatusBadge>
              <VisitMenu
                visit={v}
                onReschedule={() => setBooking(v)}
                onCancel={() => cancelVisit(v.id, 'patient')}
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
      {mine.length === 0 && (
        <EmptyState
          title="No visits yet"
          description="Book an appointment and pick a day and time. It is confirmed right away."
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
