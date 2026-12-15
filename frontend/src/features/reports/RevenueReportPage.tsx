import { useState } from 'react';
import { outlineButton } from '@/components/buttons';
import { EmptyState, ErrorState } from '@/components/EmptyState';
import { FilterTabs } from '@/components/FilterTabs';
import { FormField } from '@/components/FormField';
import { PageHeader } from '@/components/PageHeader';
import { Panel, PanelEmpty } from '@/components/Panel';
import { useBranch } from '@/features/branches/branchContext';
import { CheckedBar } from '@/features/reports/CheckedBar';
import { RevenueReport } from '@/features/reports/RevenueReport';
import { useSavedDays } from '@/features/reports/useDayCheck';
import { useRevenueReport } from '@/features/reports/useRevenueReport';
import { branchPlace } from '@/lib/branchName';
import {
  addDays,
  formatManilaTime,
  formatShortDate,
  formatWeekday,
  manilaDayKey,
  manilaToday,
} from '@/lib/dates';
import { cn } from '@/lib/utils';

// Reports (admin, staff and doctors): a branch's end-of-day revenue report for any day up to today,
// with its check (Checked by …; staff do not print the sheet, so this is the day's check), and the
// last 30 days with who checked each, to open one. It starts at the branch being worked in; the
// dashboard's EOD report button opens today's.
export function RevenueReportPage() {
  const { branches, current } = useBranch();
  const today = manilaToday();
  const [place, setPlace] = useState(current ? branchPlace(current.name) : '');
  const [day, setDay] = useState(today);
  const branch = branches.find((b) => branchPlace(b.name) === place) ?? current;
  const { report, isLoading, error, retry } = useRevenueReport(branch?.id, day);
  const recent = useSavedDays(branch?.id, addDays(today, -29), today);

  return (
    <>
      <PageHeader title="Reports" description="Each day's sales and money, and who checked it." />
      <div className="flex flex-wrap items-end gap-3 print:hidden">
        {branches.length > 1 && (
          <FilterTabs
            label="Branch"
            options={branches.map((b) => branchPlace(b.name))}
            value={branch ? branchPlace(branch.name) : place}
            onChange={setPlace}
          />
        )}
        <FormField
          label="Day"
          name="report-day"
          type="date"
          max={today}
          value={day}
          // An emptied or future day goes back to today.
          onChange={(e) => {
            const picked = e.target.value;
            setDay(picked && picked <= today ? picked : today);
          }}
        />
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0 space-y-4">
          {branch && (
            <div className="print:hidden">
              <CheckedBar branchId={branch.id} date={day} />
            </div>
          )}
          {error ? (
            <ErrorState error={error} onRetry={retry} />
          ) : isLoading || !report ? (
            <p className="text-sm text-subtle">Preparing the report…</p>
          ) : report.items.length === 0 && report.sales.orders === 0 ? (
            <EmptyState title="No sales on this day" description="Pick another day or branch." />
          ) : (
            <RevenueReport
              report={report}
              actions={
                <button type="button" onClick={() => window.print()} className={outlineButton}>
                  Print
                </button>
              }
            />
          )}
        </div>
        <Panel title="Recent days" count={recent.days.length} className="print:hidden">
          {recent.error && <ErrorState error={recent.error} onRetry={recent.retry} />}
          {!recent.error && recent.isLoading && <PanelEmpty>Loading…</PanelEmpty>}
          {!recent.error && !recent.isLoading && recent.days.length === 0 && (
            <PanelEmpty>No saved days yet. Each day is saved at 9 PM.</PanelEmpty>
          )}
          <ul className="divide-y divide-line">
            {recent.days.map((d) => (
              <li key={d.id}>
                <button
                  type="button"
                  aria-pressed={d.date === day}
                  onClick={() => setDay(d.date)}
                  className={cn(
                    'w-full rounded-lg px-2 py-2.5 text-left hover:bg-page',
                    d.date === day && 'bg-page',
                  )}
                >
                  <span className="block text-sm font-medium text-ink">
                    {formatWeekday(d.date)}
                  </span>
                  <span
                    className={cn(
                      'block text-[13px]',
                      d.checkedBy ? 'text-subtle' : 'text-warning-ink',
                    )}
                  >
                    {d.checkedBy && d.checkedAt
                      ? `Checked by ${d.checkedBy.fullName}, ${formatShortDate(manilaDayKey(d.checkedAt))}, ${formatManilaTime(d.checkedAt)}`
                      : 'Not checked yet'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}
