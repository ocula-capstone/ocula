import { useState } from 'react';
import { PHOTO_TYPES } from '@/api/exams';
import { outlineButton } from '@/components/buttons';
import { EmptyState, ErrorState } from '@/components/EmptyState';
import { EyeReading } from '@/components/EyeReading';
import { FilterTabs } from '@/components/FilterTabs';
import { PageHeader, PrimaryAction } from '@/components/PageHeader';
import { StatusBadge } from '@/components/Status';
import { statusTone } from '@/components/statusTone';
import { formatDay } from '@/features/appointments/days';
import { useVisits } from '@/features/appointments/useVisits';
import {
  FinalPrescriptionModal,
  StartExamModal,
  type Doctor,
} from '@/features/auto-refractor/ExamModals';
import { photoProblem } from '@/features/auto-refractor/rules';
import { useAttachPhoto, useExams } from '@/features/auto-refractor/useExams';
import { useBranch } from '@/features/branches/branch-context';
import { manilaToday } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { showUndo } from '@/lib/undoToast';
import type { Scan } from '@/types/clinic';

const TABS = ['All', 'Needs review', 'Exam done'];

// Today's exams at this branch, and any still under review from an earlier day, one card each. Start exam takes the readings for a
// checked-in visit (it becomes In exam); the final prescription finishes the exam (Exam done).
export function AutoRefractorPage() {
  const { current } = useBranch();
  const today = manilaToday();
  const { visits } = useVisits({ from: today, to: today });
  const { exams, isLoading, error, retry } = useExams();
  const [tab, setTab] = useState('All');
  const [starting, setStarting] = useState(false);
  const [finishing, setFinishing] = useState<Scan | null>(null);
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
        title="Auto-refractor"
        description={current ? `Today's exams at ${current.name}` : "Today's exams"}
        actions={<PrimaryAction label="Start exam" onClick={() => setStarting(true)} />}
      />
      <div className="flex flex-wrap items-center gap-3">
        <FilterTabs label="Status" options={TABS} value={tab} onChange={setTab} />
      </div>
      {error && exams.length === 0 && <ErrorState error={error} onRetry={retry} />}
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
                  {scan.day && scan.day !== today && `${formatDay(scan.day)}, `}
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
            <AddAndPd scan={scan} />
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
                <PhotoButton scan={scan} />
              </div>
            )}
          </li>
        ))}
      </ul>
      {starting && (
        <StartExamModal waiting={waiting} doctors={doctors} onClose={() => setStarting(false)} />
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

// The reading add and PD under the eyes, when they were measured.
function AddAndPd({ scan }: { scan: Scan }) {
  const [od, os] = scan.add ?? ['', ''];
  const parts = [
    (od || os) && `Add ${od || '—'} (OD) · ${os || '—'} (OS)`,
    scan.pd && `PD ${scan.pd} mm`,
  ].filter(Boolean);
  return parts.length > 0 ? (
    <p className="mt-3 text-sm text-subtle tabular-nums">{parts.join(' · ')}</p>
  ) : null;
}

// Adds the slip photo to an exam under review, or replaces it. capture opens the camera on a phone.
function PhotoButton({ scan }: { scan: Scan }) {
  const attach = useAttachPhoto();
  const label = scan.hasPhoto ? 'Replace slip photo' : 'Add slip photo';
  return (
    <label
      className={cn(
        outlineButton,
        'w-full cursor-pointer sm:w-auto',
        attach.isPending && 'pointer-events-none opacity-50',
      )}
    >
      {attach.isPending ? 'Saving photo…' : label}
      <span className="sr-only"> for {scan.patient}</span>
      <input
        type="file"
        accept={PHOTO_TYPES.join(',')}
        capture="environment"
        className="sr-only"
        onChange={(e) => {
          const photo = e.target.files?.[0];
          e.target.value = '';
          if (!photo) return;
          const problem = photoProblem(photo);
          if (problem) showUndo(problem);
          else attach.mutate({ scan, photo });
        }}
      />
    </label>
  );
}
