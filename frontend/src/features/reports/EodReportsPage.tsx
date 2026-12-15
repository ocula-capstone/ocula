import { useState } from 'react';
import { rowAction } from '@/components/buttons';
import { ErrorState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { Panel, PanelEmpty } from '@/components/Panel';
import { useBranch } from '@/features/branches/branchContext';
import { EodReportModal } from '@/features/reports/PrintEodButton';
import { useSavedDays } from '@/features/reports/useDayCheck';
import {
  addDays,
  formatManilaTime,
  formatShortDate,
  formatWeekday,
  manilaDayKey,
  manilaToday,
} from '@/lib/dates';

// The past 30 days' end-of-day reports at the branch being worked in, newest first, each saying who
// checked it or "Not checked yet"; Open shows that day's report, where it can be checked.
export function EodReportsPage() {
  const { current } = useBranch();
  const today = manilaToday();
  const { days, isLoading, error, retry } = useSavedDays(current?.id, addDays(today, -29), today);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      <PageHeader
        title="EOD reports"
        description={`The last 30 days at ${current?.name ?? 'this branch'}, and who checked each.`}
      />
      {error ? (
        <ErrorState error={error} onRetry={retry} />
      ) : (
        <Panel title="Days" count={days.length}>
          {isLoading && <PanelEmpty>Loading the reports…</PanelEmpty>}
          {!isLoading && days.length === 0 && (
            <PanelEmpty>No saved days yet. Each day is saved at 9 PM.</PanelEmpty>
          )}
          <ul className="divide-y divide-line">
            {days.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-2 py-3">
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-medium text-ink">{formatWeekday(d.date)}</p>
                  <p
                    className={
                      d.checkedBy ? 'text-[13px] text-subtle' : 'text-[13px] text-warning-ink'
                    }
                  >
                    {d.checkedBy && d.checkedAt
                      ? `Checked by ${d.checkedBy.fullName}, ${formatShortDate(manilaDayKey(d.checkedAt))}, ${formatManilaTime(d.checkedAt)}`
                      : 'Not checked yet'}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`Open ${formatWeekday(d.date)}`}
                  onClick={() => setOpen(d.date)}
                  className={rowAction}
                >
                  Open
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {open && current && (
        <EodReportModal branchId={current.id} date={open} onClose={() => setOpen(null)} />
      )}
    </>
  );
}
