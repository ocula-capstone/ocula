import { ClipboardList, Package, Users } from 'lucide-react';
import { Link } from 'react-router';
import { outlineButton, statLink } from '@/components/buttons';
import { ListRow } from '@/components/ListRow';
import { PageHeader } from '@/components/PageHeader';
import { Panel, PanelEmpty } from '@/components/Panel';
import { StatCard } from '@/components/StatCard';
import { StatusBadge } from '@/components/Status';
import { statusTone } from '@/components/statusTone';
import { useVisits } from '@/features/appointments/useVisits';
import { isInactive } from '@/features/appointments/rules';
import { needsRestock, stockLevel } from '@/features/inventory/stock';
import { useTodayLine } from '@/features/branches/useTodayLine';
import { manilaToday } from '@/lib/dates';
import { JOB_STAGES } from '@/features/job-orders/rules';
import { jobOrders, stock } from '@/mocks/samples';

// The day in one page, to read or print. No money totals by decision.
export function EodReportPage() {
  const todayLine = useTodayLine();
  const today = manilaToday();
  const { visits } = useVisits({ from: today, to: today });
  // Today's visits that still happen or happened (not cancelled or missed).
  const doctorSchedule = visits.filter((v) => !isInactive(v));
  // Every visit today that is not Completed, Cancelled or No-show: staff close or fix these.
  const unfinished = doctorSchedule.filter((v) => v.status !== 'Completed');
  const seen = doctorSchedule.filter((v) => v.status === 'Completed').length;
  const open = jobOrders.filter((j) => j.stage !== 'Picked up');
  const ready = open.filter((j) => j.stage === 'Ready').length;
  const restock = needsRestock(stock);

  return (
    <>
      <PageHeader title="End-of-day report" description={todayLine} />
      <div className="grid gap-3 sm:grid-cols-3 lg:gap-4">
        <StatCard
          label="Patients seen"
          icon={Users}
          value={String(seen)}
          inlineNote={`of ${doctorSchedule.length} booked today`}
        />
        <StatCard
          label="Job orders open"
          icon={ClipboardList}
          value={String(open.length)}
          inlineNote={`${ready} ready for pickup`}
        />
        <StatCard
          label="Items low or out"
          icon={Package}
          value={String(restock.length)}
          footer={
            // Relative, so it opens Inventory in whichever area the report is in (/staff, /doctor).
            <Link to="../inventory" relative="path" className={statLink}>
              See inventory
            </Link>
          }
        />
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-3">
          <Panel title="Needs attention" count={unfinished.length}>
            {unfinished.length === 0 && <PanelEmpty>Every visit today is closed</PanelEmpty>}
            <ol>
              {unfinished.map((v) => (
                <ListRow
                  key={v.id}
                  name={v.patient}
                  detail={`${v.service} · close or fix this visit`}
                  time={v.time}
                  status={v.status}
                />
              ))}
            </ol>
          </Panel>
          <Panel title="Visits today" count={doctorSchedule.length}>
            {doctorSchedule.length === 0 && <PanelEmpty>No visits today</PanelEmpty>}
            <ol>
              {doctorSchedule.map((v) => (
                <ListRow
                  key={v.id}
                  name={v.patient}
                  detail={v.service}
                  time={v.time}
                  status={v.status}
                />
              ))}
            </ol>
          </Panel>
        </div>
        <div className="space-y-4 lg:col-span-2">
          <Panel title="Job orders by stage">
            <dl className="divide-y divide-line">
              {JOB_STAGES.map((stage) => (
                <div key={stage} className="flex items-center justify-between py-3">
                  <dt className="text-sm text-ink">{stage}</dt>
                  <dd className="text-sm font-semibold text-ink tabular-nums">
                    {jobOrders.filter((j) => j.stage === stage).length}
                  </dd>
                </div>
              ))}
            </dl>
          </Panel>
          <Panel title="Restock">
            {restock.length === 0 && <PanelEmpty>Nothing to restock</PanelEmpty>}
            <ul className="divide-y divide-line">
              {restock.map((s) => {
                const level = stockLevel(s);
                return (
                  <li key={s.sku} className="flex items-center justify-between gap-3 py-3">
                    <span className="text-sm text-ink">{s.item}</span>
                    <StatusBadge tone={statusTone(level)}>{level}</StatusBadge>
                  </li>
                );
              })}
            </ul>
          </Panel>
        </div>
      </div>
      {/* At the end: read the day, then print it. */}
      <button type="button" onClick={() => window.print()} className={outlineButton}>
        Print report
      </button>
    </>
  );
}
