import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { errorMessage } from '@/api/client';
import { previewEod } from '@/api/reports';
import { useTodayVisits } from '@/features/appointments/useVisits';
import { useAuth } from '@/features/auth/authContext';
import { useBranch } from '@/features/branches/branchContext';
import { EodReportSheet } from '@/features/reports/EodReportSheet';
import { formatManilaTime, formatManilaToday, manilaToday } from '@/lib/dates';
import { showUndo } from '@/lib/undoToast';
import type { EodReport, VisitStatus } from '@/types/clinic';

// Checked in or further along: the patients who came in that day.
const VISITED: VisitStatus[] = ['Waiting', 'In exam', 'Exam done', 'Completed'];

// The dashboard's "EOD report": fetches today's report fresh (GET /reports/eod/preview) and opens the
// print window straight away (Print, or Save as PDF). Only the report sheet prints, not the page.
export function PrintEodButton({ className }: { className: string }) {
  const { user } = useAuth();
  const { current } = useBranch();
  const { visits } = useTodayVisits();
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<EodReport | null>(null);

  // Once the sheet is on the page, print it; it leaves when the print window closes.
  useEffect(() => {
    if (!report) return;
    const done = () => setReport(null);
    window.addEventListener('afterprint', done, { once: true });
    window.print();
    return () => window.removeEventListener('afterprint', done);
  }, [report]);

  const print = async () => {
    if (!current) return;
    setBusy(true);
    try {
      setReport(await previewEod(current.id));
    } catch (e) {
      showUndo(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  // Doctors' reports hold only their own patients, like the server's figures.
  const visited = visits.filter(
    (v) => VISITED.includes(v.status) && (user?.role !== 'optometrist' || v.doctorId === user.id),
  );

  return (
    <>
      <button type="button" onClick={print} disabled={busy || !current} className={className}>
        {busy ? 'Preparing…' : 'EOD report'}
      </button>
      {report &&
        createPortal(
          <div className="print-sheet">
            <EodReportSheet
              report={report}
              visited={visited}
              branch={current?.name ?? ''}
              day={manilaToday()}
              preparedBy={user?.fullName ?? ''}
              printedAt={`${formatManilaToday()}, ${formatManilaTime(new Date().toISOString())}`}
            />
          </div>,
          document.body,
        )}
    </>
  );
}
