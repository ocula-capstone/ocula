import { useState } from 'react';
import { outlineButton } from '@/components/buttons';
import { EmptyState, ErrorState } from '@/components/EmptyState';
import { FilterTabs } from '@/components/FilterTabs';
import { FormField } from '@/components/FormField';
import { useAuth } from '@/features/auth/authContext';
import { CheckedBar } from '@/features/reports/CheckedBar';
import { RevenueReport } from '@/features/reports/RevenueReport';
import { useRevenueReport } from '@/features/reports/useRevenueReport';
import { branchPlace } from '@/lib/branchName';
import { manilaToday } from '@/lib/dates';

// The admin's Reports page: any branch's end-of-day revenue report for any day up to today, with
// its check (Checked by …).
// Staff and doctors open the same report from their dashboard (PrintEodButton).
export function RevenueReportPage() {
  const { user } = useAuth();
  const branches = user?.branches ?? [];
  const today = manilaToday();
  const [place, setPlace] = useState(branches[0] ? branchPlace(branches[0].name) : '');
  const [day, setDay] = useState(today);
  const branch = branches.find((b) => branchPlace(b.name) === place);
  const { report, isLoading, error, retry } = useRevenueReport(branch?.id, day);

  return (
    <>
      <div className="flex flex-wrap items-end gap-3 print:hidden">
        <FilterTabs
          label="Branch"
          options={branches.map((b) => branchPlace(b.name))}
          value={place}
          onChange={setPlace}
        />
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
    </>
  );
}
