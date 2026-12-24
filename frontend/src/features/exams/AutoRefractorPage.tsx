import { Camera } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { outlineButton } from '@/components/buttons';
import { EmptyState, ErrorState, Loading } from '@/components/Panel';
import { AddAndPd, EyeReading } from '@/components/Prescriptions';
import { FilterTabs } from '@/components/Filters';
import { ConfirmDialog } from '@/components/Modal';
import { PageHeader, PrimaryAction } from '@/components/PageHeader';
import { StatusBadge } from '@/components/Status';
import { statusTone } from '@/lib/format';
import { useVisits } from '@/features/appointments/useAppointments';
import {
  CorrectionModal,
  ExamReadingsModal,
  FinalPrescriptionModal,
  StartExamModal,
  type Doctor,
} from '@/features/exams/ExamModals';
import { useDeleteDraft, useExams } from '@/features/exams/useExams';
import { useAuth } from '@/features/auth/authContext';
import { useBranch } from '@/features/branches/branchContext';
import { examinesPatients } from '@/features/patients/rules';
import { formatWeekday, manilaToday } from '@/lib/dates';
import { cn } from '@/lib/utils';
import type { Scan } from '@/types/clinic';

const TABS = ['All', 'Needs review', 'Exam done'];

// Today's exams at this branch, and any still under review from an earlier day, one card each.
// Start exam opens an exam for a checked-in visit, then takes its readings; Readings on a card adds
// the slip photo or numbers later; the final prescription finishes the exam (Exam done).
export function AutoRefractorPage() {
  const { current } = useBranch();
  const today = manilaToday();
  const { visits } = useVisits({ from: today, to: today });
  const { exams, isLoading, error, retry } = useExams();
  const [tab, setTab] = useState('All');
  // The staff dashboard's New menu opens this screen with Start exam open.
  const { state, pathname, search } = useLocation();
  const navigate = useNavigate();
  const [starting, setStarting] = useState(
    Boolean((state as { starting?: boolean } | null)?.starting),
  );
  // The dashboard's "Start exam" is used once: clear it, or a reload would open the window again.
  useEffect(() => {
    if (starting) navigate({ pathname, search }, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on arrival
  }, []);
  const [finishing, setFinishing] = useState<Scan | null>(null);
  // The draft whose readings are open: its slip photo and numbers.
  const [readingsOf, setReadingsOf] = useState<Scan | null>(null);
  // The draft being deleted, once its confirm is open.
  const [deleting, setDeleting] = useState<Scan | null>(null);
  const deleteDraft = useDeleteDraft();
  // A doctor corrects a finished exam (staff never do).
  const [correcting, setCorrecting] = useState<Scan | null>(null);
  const isDoctor = examinesPatients(useAuth().user?.role);
  const shown = exams.filter((scan) => tab === 'All' || scan.status === tab);

  const waiting = visits.filter((v) => v.status === 'Waiting' && v.day === today);
  // The doctors seen today, to name who is responsible for an exam or a prescription.
  const doctors: Doctor[] = [
    ...new Map(
      [...visits.map((v) => [v.doctorId, v.doctor]), ...exams.map((e) => [e.doctorId, e.doctor])]
        .filter((d): d is [string, string] => Boolean(d[0] && d[1]))
        .map(([id, name]) => [id, { id, name }]),
    ).values(),
  ];

  return (
    <>
      <PageHeader
        title="Eye exams"
        description={current ? `Today's exams at ${current.name}` : "Today's exams"}
        actions={<PrimaryAction label="Start exam" onClick={() => setStarting(true)} />}
      />
      <div className="flex flex-wrap items-center gap-3">
        <FilterTabs label="Status" options={TABS} value={tab} onChange={setTab} />
      </div>
      {/* Even with rows: they may be only one of the two lists (today's, earlier drafts). */}
      {error && <ErrorState error={error} onRetry={retry} />}
      {isLoading && <Loading>Loading exams…</Loading>}
      {!error && !isLoading && shown.length === 0 && (
        <EmptyState
          title={exams.length === 0 ? 'No exams yet today' : 'No exams in this tab'}
          description={
            exams.length === 0
              ? 'Start an exam for a checked-in patient to add their readings.'
              : 'Try another tab.'
          }
        />
      )}
      <ul className="grid gap-4 lg:grid-cols-2">
        {shown.map((scan) => (
          <li key={scan.id} className="rounded-2xl border border-line bg-surface p-4 lg:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-ink">{scan.patient}</h2>
                <p className="text-sm text-subtle">
                  {scan.day && scan.day !== today && `${formatWeekday(scan.day)}, `}
                  {scan.time}
                  {scan.doctor && ` · ${scan.doctor}`}
                  {scan.hasPhoto && ' · Slip photo'}
                </p>
              </div>
              <StatusBadge tone={statusTone(scan.status)}>{scan.status}</StatusBadge>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <EyeReading label="Right eye (OD)" reading={scan.od} />
              <EyeReading label="Left eye (OS)" reading={scan.os} />
            </div>
            <AddAndPd add={scan.add} pd={scan.pd} />
            {scan.status === 'Needs review' && (
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setFinishing(scan)}
                  className={cn(outlineButton, 'w-full sm:w-auto')}
                >
                  Save final prescription
                  <span className="sr-only"> for {scan.patient}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReadingsOf(scan)}
                  className={cn(outlineButton, 'w-full gap-2 sm:w-auto')}
                >
                  <Camera aria-hidden className="size-4" />
                  Readings
                  <span className="sr-only"> for {scan.patient}</span>
                </button>
                {/* shortcut: visit-tied drafts can't be deleted until the backend returns the visit to Waiting on delete; ask Renz. */}
                {!scan.visitId && (
                  <button
                    type="button"
                    onClick={() => setDeleting(scan)}
                    className={cn(outlineButton, 'w-full sm:w-auto')}
                  >
                    Delete draft
                    <span className="sr-only"> for {scan.patient}</span>
                  </button>
                )}
              </div>
            )}
            {scan.status === 'Exam done' && isDoctor && (
              <button
                type="button"
                onClick={() => setCorrecting(scan)}
                className={cn(outlineButton, 'mt-4 w-full sm:w-auto')}
              >
                Edit exam
                <span className="sr-only"> for {scan.patient}</span>
              </button>
            )}
          </li>
        ))}
      </ul>
      {starting && (
        <StartExamModal waiting={waiting} doctors={doctors} onClose={() => setStarting(false)} />
      )}
      {readingsOf && <ExamReadingsModal scan={readingsOf} onClose={() => setReadingsOf(null)} />}
      {deleting && (
        <ConfirmDialog
          title="Delete this draft exam?"
          description={`${deleting.patient}'s readings and slip photo are removed.`}
          keepLabel="Keep draft"
          confirmLabel="Delete draft"
          // Closed at once: isPending comes a tick late, so a double-click would send two deletes.
          onConfirm={() => {
            setDeleting(null);
            deleteDraft.mutate(deleting);
          }}
          onClose={() => setDeleting(null)}
        />
      )}
      {correcting && (
        <CorrectionModal
          correction={{ exam: correcting }}
          patient={correcting.patient}
          onClose={() => setCorrecting(null)}
        />
      )}
      {finishing && (
        <FinalPrescriptionModal
          scan={finishing}
          doctors={doctors}
          onClose={() => setFinishing(null)}
        />
      )}
    </>
  );
}
