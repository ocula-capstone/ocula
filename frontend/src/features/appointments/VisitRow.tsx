import { Avatar } from '@/components/Avatar';
import { cancelNote, canMarkNoShow, isInactive, nextStep } from '@/features/appointments/rules';
import { manilaToday } from '@/lib/dates';
import { cn } from '@/lib/utils';
import type { Appointment, VisitStatus } from '@/types/clinic';
import { statusTone, TONE_FILL } from '@/lib/format';
import { Link } from 'react-router';
import { tableAction, tableActionQuiet, tableActionSolid } from '@/components/buttons';
import { MoreMenu, MoreMenuItem, MoreMenuSeparator } from '@/components/MoreMenu';
import { useVisitActions } from '@/features/appointments/useAppointments';
import { ROLE_HOME, useAuth } from '@/features/auth/authContext';

// One visit as a row of the table: time, patient, doctor, status, the main action and the menu.
export function VisitRow({
  v,
  now,
  noShows,
  onReschedule,
  onRebook,
  onCancel,
  onNoShow,
  onUndoNoShow,
}: {
  v: Appointment;
  now: number;
  noShows: number;
  onReschedule: (v: Appointment) => void;
  onRebook: (v: Appointment) => void;
  onCancel: (v: Appointment) => void;
  onNoShow: (v: Appointment) => void;
  onUndoNoShow: (v: Appointment) => void;
}) {
  const away = isInactive(v);
  // Under the name: the service, the job order for a pickup, who cancelled.
  const detail = [v.service, v.note, v.status === 'Cancelled' && cancelNote(v)]
    .filter(Boolean)
    .join(' · ');
  return (
    <div role="row" className={cn(ROW, away && 'bg-page/70')}>
      <div
        role="cell"
        className="order-1 flex-1 text-sm font-semibold text-ink tabular-nums md:order-0 md:flex-none"
      >
        {v.time}
      </div>
      <div
        role="cell"
        className="order-3 flex min-w-0 basis-full items-center gap-3 md:order-0 md:basis-auto"
      >
        <Avatar
          name={v.patient}
          className={cn('size-[38px] shrink-0', away && 'bg-neutral-soft text-subtle')}
        />
        <div className="min-w-0">
          <p className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold text-ink">{v.patient}</span>
            {noShows >= 2 && (
              <span className="inline-flex h-6 shrink-0 items-center rounded-full border border-warning-line px-2.5 text-xs font-semibold whitespace-nowrap text-warning-ink">
                {noShows} no-shows
              </span>
            )}
          </p>
          <p className="truncate text-[13px] text-subtle">{detail}</p>
        </div>
      </div>
      <div role="cell" className="order-4 basis-full text-sm text-subtle md:order-0 md:basis-auto">
        {v.doctor ?? '—'}
      </div>
      <div role="cell" className="order-2 md:order-0">
        <VisitStatusPill status={v.status} />
      </div>
      <div role="cell" className="order-5 flex-1 md:order-0 md:flex-none">
        <MainAction visit={v} now={now} onRebook={onRebook} />
      </div>
      <div role="cell" className="order-6 md:order-0">
        <VisitMenu
          visit={v}
          now={now}
          onReschedule={onReschedule}
          onCancel={onCancel}
          onNoShow={onNoShow}
          onUndoNoShow={onUndoNoShow}
        />
      </div>
    </div>
  );
}

// A cancelled visit is outlined and empty, so it reads as gone next to the filled Booked pill.
const CANCELLED = 'border border-neutral-line bg-surface text-subtle';

// The status of a visit as one plain word in a pill, in the shared tone colours (TONE_FILL). Always
// the word alone: waits and times belong under the patient's name. Every pill is the same size, so
// a column of them lines up; the colour backs the word up and is never the only cue.
function VisitStatusPill({ status }: { status: VisitStatus }) {
  return (
    <span
      className={cn(
        'inline-flex h-[30px] min-w-[104px] items-center justify-center rounded-full px-3.5 text-[13px] font-semibold whitespace-nowrap',
        status === 'Cancelled' ? CANCELLED : TONE_FILL[statusTone(status)],
      )}
    >
      {status}
    </span>
  );
}

// The patient's record in the signed-in person's own area (staff or admin); for a visit not tied
// to a saved patient, the list searched by their name.
function useRecordsLink() {
  const base = ROLE_HOME[useAuth().user?.role ?? 'staff'];
  return (v: Appointment): string =>
    v.patientId
      ? `${base}/patients/${v.patientId}`
      : `${base}/patients?q=${encodeURIComponent(v.patient)}`;
}

// The main action of a row: one button, in the same column on every row.
function MainAction({
  visit: v,
  now,
  onRebook,
}: {
  visit: Appointment;
  now: number;
  onRebook: (v: Appointment) => void;
}) {
  const actions = useVisitActions();
  const recordsLink = useRecordsLink();
  const hidden = <span className="sr-only"> for {v.patient}</span>;
  const next = nextStep(v, manilaToday(new Date(now)));
  if (next)
    return (
      <button
        type="button"
        className={next.primary ? tableActionSolid : tableAction}
        onClick={() => actions[next.action](v)}
      >
        {next.label} {hidden}
      </button>
    );
  switch (v.status) {
    case 'Waiting':
    case 'In exam':
    case 'Completed':
      return (
        <Link to={recordsLink(v)} className={tableActionQuiet}>
          Open records {hidden}
        </Link>
      );
    case 'Cancelled':
    case 'No-show':
      return (
        <button type="button" className={tableAction} onClick={() => onRebook(v)}>
          Rebook {hidden}
        </button>
      );
  }
}

// The "⋯" menu: what else can be done with this visit. The risky choices (cancel, no-show) come
// last, under a line, in red.
function VisitMenu({
  visit: v,
  now,
  onReschedule,
  onCancel,
  onNoShow,
  onUndoNoShow,
}: {
  visit: Appointment;
  now: number;
  onReschedule: (v: Appointment) => void;
  onCancel: (v: Appointment) => void;
  onNoShow: (v: Appointment) => void;
  onUndoNoShow: (v: Appointment) => void;
}) {
  const recordsLink = useRecordsLink();
  const isAdmin = useAuth().user?.role === 'admin';
  const record = (
    <MoreMenuItem key="record" render={<Link to={recordsLink(v)} />}>
      Open patient record
    </MoreMenuItem>
  );
  const choose = (label: string, run: () => void, danger?: boolean) => (
    <MoreMenuItem key={label} danger={danger} onClick={run}>
      {label}
    </MoreMenuItem>
  );
  const safe: React.ReactNode[] = [];
  const risky: React.ReactNode[] = [];
  switch (v.status) {
    case 'Pending':
    case 'Booked':
      safe.push(
        choose('Reschedule', () => onReschedule(v)),
        record,
      );
      if (canMarkNoShow(v, new Date(now)))
        risky.push(choose('Mark as no-show', () => onNoShow(v), true));
      risky.push(choose('Cancel visit', () => onCancel(v), true));
      break;
    // The server only cancels a visit that is still Pending or Booked. A missed visit's main button
    // is Rebook; recalls are made by the server after a final exam.
    case 'Exam done':
    case 'Cancelled':
      safe.push(record);
      break;
    // The admin puts right a visit wrongly marked missed.
    case 'No-show':
      safe.push(record);
      if (isAdmin) safe.push(choose('Undo no-show', () => onUndoNoShow(v)));
      break;
    // Waiting, In exam and Completed: the main button already opens the records, so no menu.
  }
  // An empty space keeps the column lined up with the rows that have a menu.
  if (safe.length === 0) return <span aria-hidden className="block size-11" />;
  return (
    <MoreMenu label={`More actions for ${v.patient}`}>
      {safe}
      {risky.length > 0 && <MoreMenuSeparator />}
      {risky}
    </MoreMenu>
  );
}

// Every row of the visit table is one grid: time | patient | doctor | status | action | menu. On a
// phone the same cells wrap into a small card instead (time and status on the first line, then
// patient, doctor, action).
export const GRID =
  'md:grid md:grid-cols-[96px_minmax(0,2.4fr)_minmax(0,1.4fr)_180px_140px_44px] md:items-center md:gap-4 md:px-6';
export const ROW = `flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line/60 px-4 py-3 md:min-h-[68px] md:py-2.5 ${GRID}`;
