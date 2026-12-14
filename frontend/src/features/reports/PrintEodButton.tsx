import { useState } from 'react';
import { primaryButton } from '@/components/buttons';
import { ErrorState } from '@/components/EmptyState';
import { Modal } from '@/components/Modal';
import { useBranch } from '@/features/branches/branchContext';
import { RevenueReport } from '@/features/reports/RevenueReport';
import { useRevenueReport } from '@/features/reports/useRevenueReport';
import { manilaToday } from '@/lib/dates';

// The dashboard's "EOD report" (staff and doctors): today's revenue report of the branch being
// worked in, asked fresh each time it opens, in a preview with "Print or save PDF". Only the report
// prints.
export function PrintEodButton({ className }: { className: string }) {
  const { current } = useBranch();
  const [open, setOpen] = useState(false);
  const { report, error, retry } = useRevenueReport(current?.id, manilaToday(), open);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} disabled={!current} className={className}>
        EOD report
      </button>
      {open && (
        <Modal
          title="End-of-day report"
          onClose={() => setOpen(false)}
          className="max-w-5xl bg-page p-4 pt-14 lg:p-6 lg:pt-14 print:bg-surface"
          compact
          flush
        >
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
      )}
    </>
  );
}
