import { EmptyState, ErrorState, Loading, Panel } from '@/components/Panel';
import { Readings, Prescriptions } from '@/components/Prescriptions';
import { PageHeader } from '@/components/PageHeader';
import { useMyExams, useMyPrescriptions } from '@/features/exams/useExams';
import { codePlace } from '@/lib/format';
import { formatVisitDate, manilaToday } from '@/lib/dates';
import { mergeLoads } from '@/lib/useRefresh';

// The patient's prescriptions (expired ones marked), then their final exams with the doctor's
// notes, newest first.
export function MyRecordsPage() {
  const { exams, ...examLoad } = useMyExams();
  const { prescriptions, ...rxLoad } = useMyPrescriptions();
  const { isLoading, error } = mergeLoads(examLoad, rxLoad);
  const today = manilaToday();

  // Each half shows its own loading and error, so a retry in one never hides the other.
  return (
    <>
      <PageHeader title="My records" description="Your eye exams and prescriptions, newest first" />
      {examLoad.error && <ErrorState error={examLoad.error} onRetry={examLoad.retry} />}
      {examLoad.isLoading && <Loading>Loading your exams…</Loading>}
      {!isLoading && !error && exams.length === 0 && prescriptions.length === 0 && (
        <EmptyState
          title="No records yet"
          description="Your exams will appear here after your first visit."
        />
      )}
      {(prescriptions.length > 0 || rxLoad.error || rxLoad.isLoading) && (
        <Prescriptions prescriptions={prescriptions} today={today} load={rxLoad} />
      )}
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
              <Readings od={exam.od} os={exam.os} add={exam.add} pd={exam.pd} />
            </Panel>
          </li>
        ))}
      </ol>
    </>
  );
}
