import { Avatar } from '@/components/Avatar';
import { cancelNote, canMarkNoShow } from '@/features/appointments/groups';
import { isInactive } from '@/features/appointments/rules';
import { cn } from '@/lib/utils';
import type { Appointment, VisitStatus } from '@/types/clinic';
import type { StatusTone } from '@/components/Status';
import { statusTone } from '@/components/statusTone';
import { MoreHorizontal } from 'lucide-react';
import { Link } from 'react-router';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { checkIn, completeVisit } from '@/features/appointments/store';
import { recordsLink } from '@/features/patients/format';
import { showUndo } from '@/lib/undoToast';

// Every row is one grid: time | patient | doctor | status | action | menu. On a phone the same cells
// wrap into a small card instead (time and status on the first line, then patient, doctor, action).
export const GRID =
  'md:grid md:grid-cols-[96px_minmax(0,2.4fr)_minmax(0,1.4fr)_180px_140px_44px] md:items-center md:gap-4 md:px-6';
export const ROW = `flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line/60 px-4 py-3 md:min-h-[68px] md:py-2.5 ${GRID}`;

// One visit as a row of the table: time, patient, doctor, status, the main action and the menu.
export function VisitRow({
  v,
  now,
  noShows,
  onReschedule,
  onRebook,
  onCancel,
  onNoShow,
}: {
  v: Appointment;
  now: number;
  noShows: number;
  onReschedule: (v: Appointment) => void;
  onRebook: (v: Appointment) => void;
  onCancel: (v: Appointment) => void;
  onNoShow: (v: Appointment) => void;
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
        className="order-1 flex-1 text-sm font-semibold text-ink tabular-nums md:order-none md:flex-none"
      >
        {v.time}
      </div>
      <div
        role="cell"
        className="order-3 flex min-w-0 basis-full items-center gap-3 md:order-none md:basis-auto"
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
      <div
        role="cell"
        className="order-4 basis-full text-sm text-subtle md:order-none md:basis-auto"
      >
        {v.doctor ?? '—'}
      </div>
      <div role="cell" className="order-2 md:order-none">
        <VisitStatusPill status={v.status} />
      </div>
      <div role="cell" className="order-5 flex-1 md:order-none md:flex-none">
        <MainAction visit={v} onRebook={onRebook} />
      </div>
      <div role="cell" className="order-6 md:order-none">
        <MoreMenu
          visit={v}
          now={now}
          onReschedule={onReschedule}
          onCancel={onCancel}
          onNoShow={onNoShow}
        />
      </div>
    </div>
  );
}

// The status of a visit as one plain word in a pill. Always the word alone: waits and times belong
// under the patient's name. Every pill is the same size, so a column of them lines up; the colour
// backs the word up and is never the only cue.
const LOOK: Record<StatusTone, string> = {
  neutral: 'bg-neutral-soft text-subtle',
  warning: 'bg-warning-soft text-warning-ink',
  info: 'bg-info-soft text-info-ink',
  success: 'bg-success-soft text-success-ink',
  brand: 'bg-brand/10 text-ink',
  danger: 'bg-danger-soft text-danger-ink',
};
// A cancelled visit is outlined and empty, so it reads as gone next to the filled Booked pill.
const CANCELLED = 'border border-neutral-line bg-surface text-subtle';

function VisitStatusPill({ status }: { status: VisitStatus }) {
  return (
    <span
      className={cn(
        'inline-flex h-[30px] min-w-[104px] items-center justify-center rounded-full px-3.5 text-[13px] font-semibold whitespace-nowrap',
        status === 'Cancelled' ? CANCELLED : LOOK[statusTone(status)],
      )}
    >
      {status}
    </span>
  );
}

// The main action of a row: one button, 44px tall, in the same column on every row.
const focus =
  'outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2';
const base = `inline-flex h-11 w-full items-center justify-center rounded-[10px] text-sm font-semibold ${focus}`;
const outlineBlue = `${base} border border-brand bg-surface text-brand-text hover:bg-brand/5`;
const solid = `${base} bg-brand text-white hover:bg-brand-hover`;
const outlineGrey = `${base} border border-field-border bg-surface text-ink hover:bg-page`;

function MainAction({
  visit: v,
  onRebook,
}: {
  visit: Appointment;
  onRebook: (v: Appointment) => void;
}) {
  const hidden = <span className="sr-only"> for {v.patient}</span>;
  switch (v.status) {
    case 'Booked':
      return (
        <button type="button" className={outlineBlue} onClick={() => checkIn(v.id)}>
          Check in {hidden}
        </button>
      );
    case 'Exam done':
      return (
        <button type="button" className={solid} onClick={() => completeVisit(v.id)}>
          Complete {hidden}
        </button>
      );
    case 'Waiting':
    case 'In exam':
    case 'Completed':
      return (
        <Link to={recordsLink(v.patient)} className={outlineGrey}>
          Open records {hidden}
        </Link>
      );
    case 'Cancelled':
    case 'No-show':
      return (
        <button type="button" className={outlineBlue} onClick={() => onRebook(v)}>
          Rebook {hidden}
        </button>
      );
    default:
      return null;
  }
}

const item = 'min-h-11 px-3 text-sm';

// The "⋯" menu: what else can be done with this visit. The risky choices (cancel, no-show) come
// last, under a line, in red.
function MoreMenu({
  visit: v,
  now,
  onReschedule,
  onCancel,
  onNoShow,
}: {
  visit: Appointment;
  now: number;
  onReschedule: (v: Appointment) => void;
  onCancel: (v: Appointment) => void;
  onNoShow: (v: Appointment) => void;
}) {
  const record = (
    <DropdownMenuItem key="record" className={item} render={<Link to={recordsLink(v.patient)} />}>
      Open patient record
    </DropdownMenuItem>
  );
  const choose = (label: string, run: () => void, danger?: boolean) => (
    <DropdownMenuItem
      key={label}
      className={item}
      variant={danger ? 'destructive' : 'default'}
      onClick={run}
    >
      {label}
    </DropdownMenuItem>
  );
  const safe: React.ReactNode[] = [];
  const risky: React.ReactNode[] = [];
  switch (v.status) {
    case 'Booked':
      safe.push(
        choose('Reschedule', () => onReschedule(v)),
        record,
      );
      if (canMarkNoShow(v, new Date(now)))
        risky.push(choose('Mark as no-show', () => onNoShow(v), true));
      risky.push(choose('Cancel visit', () => onCancel(v), true));
      break;
    case 'Waiting':
      safe.push(record);
      risky.push(choose('Cancel visit', () => onCancel(v), true));
      break;
    case 'In exam':
    case 'Exam done':
    case 'Completed':
      safe.push(record);
      break;
    case 'Cancelled':
      safe.push(record);
      break;
    case 'No-show':
      // shortcut: the recalls list is not saved anywhere yet, so this only says it was done.
      safe.push(
        record,
        choose('Add to recalls', () => showUndo(`${v.patient} added to recalls`)),
      );
      break;
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`More actions for ${v.patient}`}
        className={cn(
          'grid size-11 place-items-center rounded-[10px] text-subtle hover:bg-page hover:text-ink',
          focus,
        )}
      >
        <MoreHorizontal aria-hidden className="size-5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52 p-1.5">
        {safe}
        {risky.length > 0 && <DropdownMenuSeparator />}
        {risky}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
