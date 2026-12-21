import {
  ArrowRight,
  CalendarDays,
  ChevronDown,
  PackageCheck,
  PhoneCall,
  Plus,
  Wallet,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import {
  outlineButton,
  rowAction,
  rowActionSolid,
  textLink,
  primaryButton,
  statLink,
} from '@/components/buttons';
import { PageHeader } from '@/components/PageHeader';
import { StatCard } from '@/components/StatCard';
import { useTodayVisits, useVisitActions } from '@/features/appointments/useVisits';
import { StaffBookingModal } from '@/features/appointments/StaffBookingModal';
import { WalkInModal } from '@/features/appointments/WalkInModal';
import { useAuth } from '@/features/auth/authContext';
import { PrintEodButton } from '@/features/reports/PrintEodButton';
import { cardValue, greetingFor, needsAttention, unpaidSummary } from '@/features/dashboard/format';
import { formatManilaTodayShort, manilaToday } from '@/lib/dates';
import { plural } from '@/lib/format';
import { formatPesoShort } from '@/lib/money';
import { cn } from '@/lib/utils';
import { dueWords, recallGroup } from '@/features/recalls/format';
import { useOverdueCount, useRecalls } from '@/features/recalls/useRecalls';
import { useState } from 'react';
import { from24 } from '@/features/appointments/days';
import { useClosingTime } from '@/features/branches/branchContext';
import { useStock } from '@/features/inventory/useInventory';
import { NewOrderModal } from '@/features/orders/NewOrderModal';
import { useBills } from '@/features/orders/useBilling';
import { useReadyJobOrders } from '@/features/orders/useJobOrders';
import { FilterTabs } from '@/components/FilterTabs';
import { ListRow } from '@/components/ListRow';
import { Panel, PanelData, PanelEmpty, type LoadState } from '@/components/Panel';
import type { Appointment, VisitStatus, Recall } from '@/types/clinic';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { CallLink } from '@/components/CallLink';
import { NewPatientDialog } from '@/features/patients/PatientDialogs';

// The header's two buttons share one size: smaller than a form button, so they sit beside the
// greeting without crowding it.
const headerButton = 'min-h-10 px-3.5 text-[13px]';

// The front desk's day, as designed: four numbers that point at the next job, today's queue,
// and what needs attention. Staff see balances owed but no revenue, by decision.
export function StaffDashboard() {
  const { user } = useAuth();
  const queue = useTodayVisits();
  const todayQueue = queue.visits;
  const navigate = useNavigate();
  // The header window open now: Add walk-in or one of the New menu's.
  const [open, setOpen] = useState<HeaderWindow | null>(null);
  const close = () => setOpen(null);

  const done = todayQueue.filter((v) => v.status === 'Completed').length;
  const next = todayQueue.find((v) => v.status === 'Booked');
  // The same call list as the Recalls page: due today counts here, the first five below. Overdue is
  // the server's total, as on the menu badge (the list holds at most 100).
  const recallList = useRecalls('');
  const { recalls } = recallList;
  const recallCount = (group: string) => recalls.filter((r) => recallGroup(r) === group).length;
  const overdueCount = useOverdueCount();
  const overdue = overdueCount ?? 0;
  // The same lists as Job orders' Glasses ready, Billing's Unpaid tab and Inventory, at this branch.
  const readyList = useReadyJobOrders();
  const ready = readyList.jobOrders.length;
  const unpaid = useBills('Unpaid', '');
  const owed = unpaid.bills;
  const stockList = useStock();
  const { total: owedTotal, oldest } = unpaidSummary(owed);
  const closes = useClosingTime();

  return (
    <>
      <PageHeader
        title={greetingFor(user?.fullName ?? '')}
        description={[formatManilaTodayShort(), closes && `Clinic open until ${from24(closes)}`]
          .filter(Boolean)
          .join(' · ')}
        actions={
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setOpen('walkIn')}
              className={cn(outlineButton, headerButton, 'bg-surface')}
            >
              Add walk-in
            </button>
            <PrintEodButton className={cn(outlineButton, headerButton, 'bg-surface')} />
            <NewMenu onPick={setOpen} />
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <StatCard
          label="Today's visits"
          icon={CalendarDays}
          value={cardValue(queue, () => String(todayQueue.length))}
          inlineNote={`${done} done · ${todayQueue.length - done} left`}
          footer={
            next ? (
              <Link to="/staff/appointments" className={statLink}>
                Next: {next.time} · {next.patient}
              </Link>
            ) : (
              <span className="text-subtle">Nothing booked next</span>
            )
          }
        />
        <StatCard
          warm={overdue > 0}
          label="Overdue recalls"
          icon={PhoneCall}
          value={overdueCount === undefined ? '…' : String(overdue)}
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
        <StatCard
          label="Ready for pickup"
          icon={PackageCheck}
          value={cardValue(readyList, () => String(ready))}
          inlineNote={ready === 1 ? 'job order' : 'job orders'}
          footer={
            // No texting (SMS is out of scope): the call list's Glasses ready tab.
            <Link to="/staff/recalls" state={{ tab: 'Glasses ready' }} className={statLink}>
              View ready orders
            </Link>
          }
        />
        <StatCard
          label="Unpaid balances"
          icon={Wallet}
          value={cardValue(unpaid, () => formatPesoShort(owedTotal))}
          footer={
            <span className="text-subtle">
              {plural(owed.length, 'invoice')}
              {owed.length > 0 && ` · oldest ${plural(oldest, 'day')}`}
            </span>
          }
        />
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-3">
        <TodayQueue queue={queue} className="xl:col-span-2" />
        <div className="space-y-4">
          <NeedsAttention
            data={{ stock: stockList.rows, bills: owed }}
            isLoading={stockList.isLoading || unpaid.isLoading}
            error={stockList.error ?? unpaid.error}
            retry={() => {
              stockList.retry();
              unpaid.retry();
            }}
          />
          <RecallsToCall {...recallList} />
        </div>
      </div>
      {open === 'walkIn' && <WalkInModal onClose={close} />}
      {open === 'patient' && (
        <NewPatientDialog onCreated={(id) => navigate(`/staff/patients/${id}`)} onClose={close} />
      )}
      {open === 'book' && <StaffBookingModal start={{ day: manilaToday() }} onClose={close} />}
      {open === 'order' && <NewOrderModal onClose={close} />}
    </>
  );
}

// What the desk does next for each person: confirm an online booking, complete who has finished
// the exam, or check in who is booked. Waiting and in-exam visits move on by themselves; completed
// ones have nothing left.
const NEXT_STEP: Partial<
  Record<
    VisitStatus,
    { label: string; action: 'confirm' | 'complete' | 'checkIn'; primary?: boolean }
  >
> = {
  Pending: { label: 'Confirm', action: 'confirm', primary: true },
  'Exam done': { label: 'Complete', action: 'complete', primary: true },
  Booked: { label: 'Check in', action: 'checkIn' },
};

// The button for a visit's next step, always in the same place and the same size. A visit with
// nothing left to do leaves an empty place, so the rows above and below keep their columns.
function NextStepButton({ visit }: { visit: Appointment }) {
  const actions = useVisitActions();
  const next = NEXT_STEP[visit.status];
  if (!next) return null;
  const run = actions[next.action];
  return (
    <button
      type="button"
      onClick={() => run(visit)}
      className={next.primary ? rowActionSolid : rowAction}
    >
      {next.label} <span className="sr-only">for {visit.patient}</span>
    </button>
  );
}

// Today's visits in time order. "Upcoming" hides the finished ones; "All" shows the whole day.
function TodayQueue({
  queue,
  className,
}: {
  queue: ReturnType<typeof useTodayVisits>;
  className?: string;
}) {
  const { visits } = queue;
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
      <PanelData {...queue}>
        {shown.length === 0 && (
          <PanelEmpty>
            {visits.length === 0 ? 'No visits today' : 'No more visits today'}
          </PanelEmpty>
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
      </PanelData>
      <Link to="/staff/appointments" className={cn(textLink, 'mt-2 gap-1.5 px-2')}>
        View all appointments
        <ArrowRight aria-hidden className="size-4" />
      </Link>
    </Panel>
  );
}

type HeaderWindow = 'walkIn' | 'patient' | 'book' | 'order';

// A job order is made by an order with glasses, so New bill and New job order open the same
// window. Start exam needs the exams screen's doctors and checked-in list, so it opens there.
const CHOICES = [
  { label: 'New patient', window: 'patient' },
  { label: 'Book an appointment', window: 'book' },
  { label: 'New bill', window: 'order' },
  { label: 'New job order', window: 'order' },
  { label: 'Start exam' },
] as const;

// The "+ New" button in the dashboard header: each choice opens its create window.
function NewMenu({ onPick }: { onPick: (window: HeaderWindow) => void }) {
  const navigate = useNavigate();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<button type="button" className={cn(primaryButton, headerButton, 'gap-1.5')} />}
      >
        <Plus aria-hidden className="size-4" />
        New
        <ChevronDown aria-hidden className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {CHOICES.map((choice) => (
          <DropdownMenuItem
            key={choice.label}
            className="min-h-11 px-3 text-sm text-ink"
            onClick={() =>
              'window' in choice
                ? onPick(choice.window)
                : navigate('/staff/auto-refractor', { state: { starting: true } })
            }
          >
            {choice.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// Late lab work, low stock and old unpaid balances, most urgent first. The dot only adds colour:
// every line says in words what is wrong.
function NeedsAttention({
  data,
  ...load
}: LoadState & { data: Parameters<typeof needsAttention>[0] }) {
  const items = needsAttention(data);
  return (
    <Panel title="Needs attention">
      <PanelData {...load}>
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
      </PanelData>
    </Panel>
  );
}

// People to phone today: overdue first, then due today. Later ones stay on the Recalls page.
function RecallsToCall({ recalls, ...load }: LoadState & { recalls: Recall[] }) {
  // At most five; "View all" opens the rest.
  // The list comes soonest due first, so the most overdue lead.
  const toCall = recalls.filter((r) => recallGroup(r) !== 'Upcoming').slice(0, 5);
  return (
    <Panel
      title="Recalls to call"
      action={
        <Link to="/staff/recalls" className={textLink}>
          View all
        </Link>
      }
    >
      <PanelData {...load}>
        {toCall.length === 0 && <PanelEmpty>No recalls to call</PanelEmpty>}
        <ul>
          {toCall.map((r) => (
            <ListRow
              key={r.id}
              avatar={false}
              name={r.patient}
              detail={
                <span className={cn(recallGroup(r) === 'Overdue' && 'text-warning-ink')}>
                  {`${r.reason} · ${dueWords(r)}`}
                </span>
              }
              action={r.phone && <CallLink variant="icon" phone={r.phone} name={r.patient} />}
            />
          ))}
        </ul>
      </PanelData>
    </Panel>
  );
}
