import { useState } from 'react';
import { primaryButton } from '@/components/buttons';
import { ErrorState } from '@/components/EmptyState';
import { Modal } from '@/components/Modal';
import { useBranch } from '@/features/branches/branchContext';
import { CheckedBar } from '@/features/reports/CheckedBar';
import { RevenueReport } from '@/features/reports/RevenueReport';
import { useRevenueReport } from '@/features/reports/useRevenueReport';
import { manilaToday } from '@/lib/dates';

// The dashboard's "EOD report" (staff and doctors): today's revenue report of the branch being
// worked in.
export function PrintEodButton({ className }: { className: string }) {
  const { current } = useBranch();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} disabled={!current} className={className}>
        EOD report
      </button>
      {open && current && (
        <EodReportModal branchId={current.id} date={manilaToday()} onClose={() => setOpen(false)} />
      )}
    </>
  );
}

// One branch's end-of-day revenue report for one day, asked fresh each time it opens, with its
// check on top (Checked by …) and "Print or save PDF". Only the report prints.
export function EodReportModal({
  branchId,
  date,
  onClose,
}: {
  branchId: string;
  date: string;
  onClose: () => void;
}) {
  const { report, error, retry } = useRevenueReport(branchId, date);
  return (
    <Modal
      title="End-of-day report"
      onClose={onClose}
      className="max-w-5xl bg-page p-4 pt-14 lg:p-6 lg:pt-14 print:bg-surface"
      compact
      flush
    >
      <div className="mb-4 print:hidden">
        <CheckedBar branchId={branchId} date={date} />
      </div>
      {error ? (
        <ErrorState error={error} onRetry={retry} />
      ) : !report ? (
        <p className="p-6 text-sm text-subtle">Preparing the report…</p>
      ) : (
        <div className="print-sheet">
          <RevenueReport
            report={report}
            actions={
              <button type="button" onClick={() => window.print()} className={primaryButton}>
                Print or save PDF
              </button>
            }
          />
        </div>
      )}
    </Modal>
  );
}
