import { Banknote, Boxes, CalendarDays, PhoneCall, Wallet } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { NAV } from '@/app/nav';
import { outlineButton, statLink } from '@/components/buttons';
import { ConfirmDialog } from '@/components/Modal';
import { PageHeader } from '@/components/PageHeader';
import { ErrorState, Panel } from '@/components/Panel';
import { StatCard } from '@/components/StatCard';
import { useTodayVisits } from '@/features/appointments/useAppointments';
import { useAuth } from '@/features/auth/authContext';
import { useBranch, useTodayLine } from '@/features/branches/branchContext';
import { greetingFor, unpaidSummary } from '@/features/dashboard/format';
import { stockLevel } from '@/features/inventory/rules';
import { useStock } from '@/features/inventory/useInventory';
import { useBills } from '@/features/orders/useOrders';
import { useOverdueCount } from '@/features/recalls/useRecalls';
import { useRevenueReport } from '@/features/reports/useRevenueReport';
import { manilaToday } from '@/lib/dates';
import { plural } from '@/lib/format';
import { formatPesoShort } from '@/lib/money';
import { useMutation } from '@tanstack/react-query';
import { errorMessage } from '@/api/client';
import { markNoShows } from '@/api/appointments';
import { runRecalls } from '@/api/recalls';
import { showError, showUndo } from '@/lib/undoToast';
import { cardValue, loaded, mergeLoads, useRefresh } from '@/lib/useRefresh';

// The two jobs that also run every night, with what each does, for the confirm.
const TOOLS = {
  recalls: {
    label: 'Update recalls now',
    ask: 'Checkups are worked out from the latest exams, and patients due with a login are notified.',
  },
  noShows: {
    label: 'Mark no-shows now',
    ask: 'Pending and booked visits not checked in after their branch closed become no-shows.',
  },
} as const;

// The admin's day at the branch picked in the branch menu: money collected, visits, overdue
// recalls, low stock and what is owed; the admin pages; and the nightly jobs, run now when a night was missed.
export function AdminDashboard() {
  const { user } = useAuth();
  const todayLine = useTodayLine();
  const today = useTodayVisits();
  const { visits } = today;
  const overdue = useOverdueCount();
  const stockList = useStock();
  const low = stockList.rows.filter((s) => stockLevel(s.quantity, s.low) !== 'In stock').length;
  const unpaid = useBills('Unpaid', '');
  const owed = unpaid.bills;
  const { total: owedTotal } = unpaidSummary(owed);
  const done = visits.filter((v) => v.status === 'Completed').length;
  // Today's money at the branch picked, from the revenue report (the admin may see money).
  const { current } = useBranch();
  const revenue = useRevenueReport(current?.id, manilaToday());
  const recalls = useRunRecalls();
  const noShows = useMarkNoShows();
  const [asking, setAsking] = useState<keyof typeof TOOLS | null>(null);
  const run = { recalls, noShows };
  const cards = mergeLoads(revenue, today, overdue, stockList, unpaid);

  return (
    <>
      <PageHeader title={greetingFor(user?.fullName ?? '')} description={todayLine} />
      {cards.error && <ErrorState error={cards.error} onRetry={cards.retry} />}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5 lg:gap-4">
        <StatCard
          label="Collected today"
          icon={Banknote}
          value={cardValue(revenue, () => formatPesoShort(revenue.report!.collections.total))}
          inlineNote={revenue.report && `${formatPesoShort(revenue.report.sales.net)} sales`}
          footer={
            <Link to="/admin/reports" className={statLink}>
              Open report
            </Link>
          }
        />
        <StatCard
          label="Today's visits"
          icon={CalendarDays}
          value={cardValue(today, () => String(visits.length))}
          inlineNote={loaded(today) ? `${done} done` : undefined}
        />
        <StatCard
          warm={!!overdue.count}
          label="Overdue recalls"
          icon={PhoneCall}
          value={cardValue(overdue, () => String(overdue.count))}
        />
        <StatCard
          warm={low > 0}
          label="Low stock"
          icon={Boxes}
          value={cardValue(stockList, () => String(low))}
          inlineNote={loaded(stockList) ? (low === 1 ? 'item' : 'items') : undefined}
          footer={
            <Link to="/admin/inventory" className={statLink}>
              Open inventory
            </Link>
          }
        />
        <StatCard
          label="Unpaid balances"
          icon={Wallet}
          value={cardValue(unpaid, () => formatPesoShort(owedTotal))}
          footer={
            loaded(unpaid) && <span className="text-subtle">{plural(owed.length, 'order')}</span>
          }
        />
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Admin pages">
          <ul className="grid gap-2 px-2 py-1 sm:grid-cols-2">
            {NAV.admin
              .filter((item) => !item.end)
              .map((item) => (
                <li key={item.to}>
                  <Link to={item.to} className={`${outlineButton} w-full justify-start gap-2`}>
                    <item.icon aria-hidden className="size-4" />
                    {item.label}
                  </Link>
                </li>
              ))}
          </ul>
        </Panel>
        <Panel title="Tools">
          <p className="px-2 text-[13px] text-subtle">
            These run by themselves every night. Run one now if a night was missed.
          </p>
          <div className="flex flex-wrap gap-2 px-2 py-3">
            {(Object.keys(TOOLS) as (keyof typeof TOOLS)[]).map((key) => (
              <button
                key={key}
                type="button"
                disabled={run[key].isPending}
                onClick={() => setAsking(key)}
                className={outlineButton}
              >
                {run[key].isPending ? 'Running…' : TOOLS[key].label}
              </button>
            ))}
          </div>
        </Panel>
      </div>
      {asking && (
        <ConfirmDialog
          title={`${TOOLS[asking].label}?`}
          description={TOOLS[asking].ask}
          confirmLabel="Run now"
          onConfirm={() => {
            run[asking].mutate();
            setAsking(null);
          }}
          onClose={() => setAsking(null)}
        />
      )}
    </>
  );
}

// The admin's two tools: the nightly jobs run now (for a missed night, or to see a change at once).
// Each says what it did and refreshes the lists it changes.

function useRunRecalls() {
  const refresh = useRefresh('recall');
  return useMutation({
    mutationFn: runRecalls,
    onSuccess: (r) =>
      showUndo(
        `Recalls updated: ${plural(r.created, 'new checkup')}, ${plural(r.notified, 'patient')} notified`,
      ),
    onError: (e) => showError(errorMessage(e)),
    onSettled: refresh,
  });
}

function useMarkNoShows() {
  const refresh = useRefresh('noShows');
  return useMutation({
    mutationFn: markNoShows,
    onSuccess: (r) => showUndo(`${plural(r.marked, 'visit')} marked as no-show`),
    onError: (e) => showError(errorMessage(e)),
    onSettled: refresh,
  });
}
