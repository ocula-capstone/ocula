import { useState } from 'react';
import { outlineButton } from '@/components/buttons';
import { EmptyState, ErrorState } from '@/components/EmptyState';
import { FilterTabs } from '@/components/FilterTabs';
import { ListRow } from '@/components/ListRow';
import { PageHeader } from '@/components/PageHeader';
import { Panel } from '@/components/Panel';
import { daysIn, nextSevenDays } from '@/features/appointments/days';
import { doctorsVisits } from '@/features/appointments/rules';
import { useVisits } from '@/features/appointments/useVisits';
import { useAuth } from '@/features/auth/authContext';
import { useBranch } from '@/features/branches/branchContext';
import { StartExamModal } from '@/features/exams/ExamModals';
import { formatWeekday, manilaToday } from '@/lib/dates';
import type { Appointment } from '@/types/clinic';

const TABS = ['Today', 'Next 7 days', 'Whole branch'];

// The doctor's own visits at this branch (and those booked for any doctor), today or the next 7
// days, one card per day; Whole branch is every doctor's today, to cover a colleague's patient. A
// checked-in patient today has Start exam, which takes the readings with this doctor responsible.
export function DoctorSchedulePage() {
  const { user } = useAuth();
  const { current } = useBranch();
  const today = manilaToday();
  const [tab, setTab] = useState(TABS[0]);
  const [starting, setStarting] = useState<Appointment | null>(null);
  const range = tab === 'Next 7 days' ? nextSevenDays(today) : { from: today, to: today };
  const { visits, isLoading, error, retry } = useVisits(range);
  const mine = doctorsVisits(visits, tab === 'Whole branch' ? null : (user?.id ?? ''));
  const waiting = mine.filter((v) => v.day === today && v.status === 'Waiting');
  const me = user ? [{ id: user.id, name: user.fullName }] : [];

  return (
    <>
      <PageHeader
        title="My schedule"
        description={current ? `Your visits at ${current.name}` : 'Your visits'}
      />
      <FilterTabs label="Range" options={TABS} value={tab} onChange={setTab} />
      {error && visits.length === 0 && <ErrorState error={error} onRetry={retry} />}
      {isLoading && <p className="text-sm text-subtle">Loading your visits…</p>}
      {!error && !isLoading && mine.length === 0 && (
        <EmptyState
          title={tab === 'Next 7 days' ? 'No visits in the next 7 days' : 'No visits today'}
          description="Visits booked for you, or for any doctor, show here."
        />
      )}
      {daysIn(range).map((day) => {
        const dayVisits = mine.filter((v) => v.day === day);
        if (dayVisits.length === 0) return null;
        return (
          <Panel
            key={day}
            title={day === today ? 'Today' : formatWeekday(day)}
            count={dayVisits.length}
          >
            <ol>
              {dayVisits.map((v) => (
                <ListRow
                  key={v.id}
                  name={v.patient}
                  detail={
                    v.doctorId === user?.id
                      ? v.service
                      : `${v.service} · ${v.doctor ?? 'Any doctor'}`
                  }
                  time={v.time}
                  status={v.status}
                  current={v.status === 'In exam'}
                  action={
                    waiting.includes(v) && (
                      <button
                        type="button"
                        onClick={() => setStarting(v)}
                        className={outlineButton}
                      >
                        Start exam<span className="sr-only"> for {v.patient}</span>
                      </button>
                    )
                  }
                />
              ))}
            </ol>
          </Panel>
        );
      })}
      {starting && (
        <StartExamModal
          waiting={waiting}
          doctors={me}
          picked={starting}
          onClose={() => setStarting(null)}
        />
      )}
    </>
  );
}
