import { EmptyState, ErrorState } from '@/components/EmptyState';
import { AddAndPd, EyeReading } from '@/components/EyeReading';
import { PageHeader } from '@/components/PageHeader';
import { Panel } from '@/components/Panel';
import { useMyRecords } from '@/features/exams/useExams';
import { formatVisitDate } from '@/features/patients/format';
import { Prescriptions } from '@/features/patients/PatientSections';
import { codePlace } from '@/lib/branchName';
import { manilaToday } from '@/lib/dates';

// The patient's prescriptions (expired ones marked), then their final exams with the doctor's
// notes, newest first.
export function MyRecordsPage() {
  const { exams, prescriptions, isLoading, error, retry } = useMyRecords();
  const today = manilaToday();

  return (
    <>
      <PageHeader title="My records" description="Your eye exams and prescriptions, newest first" />
      {error && <ErrorState error={error} onRetry={retry} />}
      {isLoading && <p className="text-sm text-subtle">Loading your records…</p>}
      {!isLoading && !error && exams.length === 0 && prescriptions.length === 0 && (
        <EmptyState
          title="No records yet"
          description="Your exams will appear here after your first visit."
        />
      )}
      {prescriptions.length > 0 && <Prescriptions prescriptions={prescriptions} today={today} />}
      <ol className="space-y-4">
        {exams.map((exam, index) => (
          <li key={exam.id}>
            <Panel title={formatVisitDate(exam.day, today)}>
              <p className="text-sm text-subtle">
                Eye exam · {exam.doctor} · {codePlace(exam.branch)}
                {index === 0 && ' · Latest'}
              </p>
              {exam.diagnosis && <p className="mt-3 text-sm text-ink">{exam.diagnosis}</p>}
              {exam.recommendations && (
                <p className="mt-1 text-sm text-ink">{exam.recommendations}</p>
              )}
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <EyeReading label="OD" reading={exam.od} />
                <EyeReading label="OS" reading={exam.os} />
              </div>
              <AddAndPd add={exam.add} pd={exam.pd} />
            </Panel>
          </li>
        ))}
      </ol>
    </>
  );
}
