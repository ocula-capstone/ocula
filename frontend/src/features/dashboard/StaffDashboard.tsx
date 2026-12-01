import { ArrowRight, ChevronDown, Plus } from 'lucide-react';
import { Link } from 'react-router';
import {
  outlineButton,
  rowAction,
  rowActionSolid,
  textLink,
  primaryButton,
} from '@/components/buttons';
import { PageHeader } from '@/components/PageHeader';
import { useTodayVisits, checkIn, completeVisit } from '@/features/appointments/store';
import { useAuth } from '@/features/auth/auth-context';
import { greetingFor, needsAttention } from '@/features/dashboard/summary';
import { formatManilaTodayShort } from '@/lib/dates';
import { plural } from '@/lib/format';
import { formatPesoShort, sumCentavos } from '@/lib/money';
import { cn } from '@/lib/utils';
import { clinicClosesAt, jobOrders, receipts, recalls, stock } from '@/mocks/samples';
import { useState, type ReactNode } from 'react';
import { FilterTabs } from '@/components/FilterTabs';
import { ListRow } from '@/components/ListRow';
import { Panel, PanelEmpty } from '@/components/Panel';
import type { Appointment, VisitStatus, Recall } from '@/types/clinic';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { CallLink } from '@/components/CallLink';

// The link at the foot of a stat card, with a tall tap area that does not push the card taller.
const footerLink = '-my-3.5 inline-block py-3.5 font-medium text-brand-link hover:underline';

// The front desk's day, as designed: four numbers that point at the next job, today's queue,
// and what needs attention. Staff see balances owed but no revenue, by decision.
export function StaffDashboard() {
  const { user } = useAuth();
  const todayQueue = useTodayVisits();

  const done = todayQueue.filter((v) => v.status === 'Completed').length;
  const next = todayQueue.find((v) => v.status === 'Booked');
  const recallCount = (status: string) => recalls.filter((r) => r.status === status).length;
  const overdue = recallCount('Overdue');
  const ready = jobOrders.filter((j) => j.stage === 'Ready').length;
  const owed = receipts.filter((r) => r.status !== 'Paid');
  const owedTotal = sumCentavos(owed.map((r) => r.amount)) / 100;
  const oldest = Math.max(0, ...owed.map((r) => r.ageDays));

  return (
    <>
      <PageHeader
        title={greetingFor(user?.fullName ?? '')}
        description={[
          formatManilaTodayShort(),
          clinicClosesAt && `Clinic open until ${clinicClosesAt}`,
        ]
          .filter(Boolean)
          .join(' · ')}
        actions={
          <div className="flex items-center gap-3">
            {/* shortcut: opens the patient list until the walk-in form exists (button round 1). */}
            <Link
              to="/staff/patients"
              className={cn(outlineButton, 'border-line bg-surface lg:min-h-10')}
            >
              Add walk-in
            </Link>
            <NewMenu />
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <StaffStat
          label="Today's visits"
          value={String(todayQueue.length)}
          inlineNote={`${done} done · ${todayQueue.length - done} left`}
          footer={
            next ? (
              <Link to="/staff/appointments" className={footerLink}>
                Next: {next.time} · {next.patient}
              </Link>
            ) : (
              <span className="text-subtle">Nothing booked next</span>
            )
          }
        />
        <StaffStat
          warm={overdue > 0}
          label="Overdue recalls"
          value={String(overdue)}
          inlineNote={`+${recallCount('Due today')} due today`}
          footer={
            <Link
              to="/staff/recalls"
              className="-my-3.5 inline-flex items-center gap-1 py-3.5 font-medium text-warning-ink hover:underline"
            >
              {overdue > 0 ? 'Call list ready' : 'Open recalls'}
              <ArrowRight aria-hidden className="size-3.5" />
            </Link>
          }
        />
        <StaffStat
          label="Ready for pickup"
          value={String(ready)}
          inlineNote="job orders"
          footer={
            // shortcut: opens the job orders board, where the Ready column is, until texting exists.
            <Link to="/staff/job-orders" className={footerLink}>
              Send pickup texts
            </Link>
          }
        />
        <StaffStat
          label="Unpaid balances"
          value={formatPesoShort(owedTotal)}
          footer={
            <span className="text-subtle">
              {plural(owed.length, 'invoice')}
              {owed.length > 0 && ` · oldest ${plural(oldest, 'day')}`}
            </span>
          }
        />
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-3">
        <TodayQueue visits={todayQueue} className="xl:col-span-2" />
        <div className="space-y-4">
          <NeedsAttention data={{ jobOrders, stock, receipts }} />
          <RecallsToCall recalls={recalls} />
        </div>
      </div>
    </>
  );
}

// What the desk does next for each person: complete who has finished the exam, or check in who is
// booked. Waiting and in-exam visits move on by themselves; completed ones have nothing left.
const NEXT_STEP: Partial<
  Record<VisitStatus, { label: string; run: (id: string) => void; primary?: boolean }>
> = {
  'Exam done': { label: 'Complete', run: completeVisit, primary: true },
  Booked: { label: 'Check in', run: checkIn },
};

// The button for a visit's next step, always in the same place and the same size. A visit with
// nothing left to do leaves an empty place, so the rows above and below keep their columns.
function NextStepButton({ visit }: { visit: Appointment }) {
  const next = NEXT_STEP[visit.status];
  if (!next) return null;
  return (
    <button
      type="button"
      onClick={() => next.run(visit.id)}
      className={next.primary ? rowActionSolid : rowAction}
    >
      {next.label} <span className="sr-only">for {visit.patient}</span>
    </button>
  );
}

// Today's visits in time order. "Upcoming" hides the finished ones; "All" shows the whole day.
function TodayQueue({ visits, className }: { visits: Appointment[]; className?: string }) {
  const [tab, setTab] = useState('Upcoming');
  const waiting = visits.filter((v) => v.status === 'Waiting').length;
  const shown = visits.filter((v) => tab === 'All' || v.status !== 'Completed');

  return (
    <Panel
      title="Today's queue"
      note={`${waiting} waiting`}
      className={className}
      action={
        <FilterTabs soft label="Show" options={['Upcoming', 'All']} value={tab} onChange={setTab} />
      }
    >
      {shown.length === 0 && (
        <PanelEmpty>{visits.length === 0 ? 'No visits today' : 'No more visits today'}</PanelEmpty>
      )}
      <ul>
        {shown.map((v) => (
          <ListRow
            key={v.id}
            name={v.patient}
            detail={v.service}
            time={v.time}
            status={v.status}
            avatarTone="brand"
            action={<NextStepButton visit={v} />}
          />
        ))}
      </ul>
      <Link to="/staff/appointments" className={cn(textLink, 'mt-2 gap-1.5 px-2')}>
        View all appointments
        <ArrowRight aria-hidden className="size-4" />
      </Link>
    </Panel>
  );
}

// shortcut: each choice opens the screen where that thing is created; the create forms
// themselves arrive with each feature's button round.
const CHOICES = [
  { label: 'New patient', to: '/staff/patients' },
  { label: 'Book an appointment', to: '/staff/appointments' },
  { label: 'New bill', to: '/staff/billing' },
  { label: 'New job order', to: '/staff/job-orders' },
  { label: 'New scan', to: '/staff/auto-refractor' },
];

// The "+ New" button in the dashboard header.
function NewMenu() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<button type="button" className={cn(primaryButton, 'gap-2 lg:min-h-10')} />}
      >
        <Plus aria-hidden className="size-4" strokeWidth={2} />
        New
        <ChevronDown aria-hidden className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {CHOICES.map(({ label, to }) => (
          <DropdownMenuItem
            key={to}
            className="min-h-11 px-3 text-sm text-ink"
            render={<Link to={to} />}
          >
            {label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// One of the four cards on the staff dashboard: a label, a big number with a small note beside
// it, and a line underneath (usually a link to the screen that deals with it).
// `warm` is the amber card, used while something is overdue.
function StaffStat({
  label,
  value,
  inlineNote,
  footer,
  warm,
}: {
  label: string;
  value: string;
  // Small text beside the number, e.g. "5 done · 3 left".
  inlineNote?: string;
  footer?: ReactNode;
  warm?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        'rounded-2xl border p-3.5 lg:p-5',
        warm ? 'border-warning-line bg-warning-soft' : 'border-line bg-surface',
      )}
    >
      <p className={cn('text-[13px] font-medium', warm ? 'text-warning-ink' : 'text-subtle')}>
        {label}
      </p>
      <p className="mt-2 flex flex-wrap items-baseline gap-x-2">
        <span className="text-3xl leading-none font-bold tracking-tight text-ink tabular-nums">
          {value}
        </span>
        {inlineNote && (
          <span className={cn('text-[13px]', warm ? 'text-warning-ink' : 'text-subtle')}>
            {inlineNote}
          </span>
        )}
      </p>
      {footer && <div className="mt-3 text-[13px]">{footer}</div>}
    </div>
  );
}

// Late lab work, low stock and old unpaid balances, most urgent first. The dot only adds colour:
// every line says in words what is wrong.
function NeedsAttention({ data }: { data: Parameters<typeof needsAttention>[0] }) {
  const items = needsAttention(data);
  return (
    <Panel title="Needs attention">
      {items.length === 0 && <PanelEmpty>Nothing needs attention</PanelEmpty>}
      <ul className="space-y-3 pt-1">
        {items.map((item) => (
          <li key={item.id} className="flex items-start gap-3 px-2">
            <span
              aria-hidden
              className={cn(
                'mt-1.5 size-2 shrink-0 rounded-full',
                item.tone === 'danger' ? 'bg-danger' : 'bg-warning',
              )}
            />
            <div>
              <p className="text-sm font-medium text-ink">{item.title}</p>
              <p className="text-[13px] text-subtle">{item.detail}</p>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

// People to phone today: overdue first, then due today. Later ones stay on the Recalls page.
function RecallsToCall({ recalls }: { recalls: Recall[] }) {
  // At most five; "View all" opens the rest.
  const toCall = recalls
    .filter((r) => r.status !== 'Upcoming')
    .sort((a, b) => Number(a.status !== 'Overdue') - Number(b.status !== 'Overdue'))
    .slice(0, 5);
  return (
    <Panel
      title="Recalls to call"
      action={
        <Link to="/staff/recalls" className={textLink}>
          View all
        </Link>
      }
    >
      {toCall.length === 0 && <PanelEmpty>No recalls to call</PanelEmpty>}
      <ul>
        {toCall.map((r) => (
          <ListRow
            key={r.id}
            avatar={false}
            name={r.patient}
            detail={
              <span className={cn(r.status === 'Overdue' && 'text-warning-ink')}>
                {`${r.reason} · ${r.due}`}
              </span>
            }
            action={<CallLink icon phone={r.phone} name={r.patient} />}
          />
        ))}
      </ul>
    </Panel>
  );
}
