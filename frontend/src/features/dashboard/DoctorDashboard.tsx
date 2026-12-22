import { Activity, Eye, Users } from 'lucide-react';
import { Link } from 'react-router';
import { outlineButton, textLink } from '@/components/buttons';
import { ListRow } from '@/components/ListRow';
import { PageHeader } from '@/components/PageHeader';
import { ErrorState, Panel, PanelData, PanelEmpty } from '@/components/Panel';
import { StatCard } from '@/components/StatCard';
import { doctorsVisits } from '@/features/appointments/rules';
import { useTodayVisits } from '@/features/appointments/useAppointments';
import { useAuth } from '@/features/auth/authContext';
import { PrintEodButton } from '@/features/reports/PrintEodButton';
import { greetingFor } from '@/features/dashboard/format';
import { formatLastVisit } from '@/features/patients/rules';
import { manilaToday } from '@/lib/dates';
import { useTodayLine } from '@/features/branches/branchContext';
import { useExamsThisWeek } from '@/features/exams/useExams';
import { usePatientCount, useRecentPatients } from '@/features/patients/usePatientList';
import { cardValue, loaded, loadOf, mergeLoads } from '@/lib/useRefresh';

// The optometrist's day: the schedule, with the patient being seen now outlined; their final exams
// this week, every patient file, and the patients seen most recently.
export function DoctorDashboard() {
  const { user } = useAuth();
  const todayLine = useTodayLine();
  const today = manilaToday();
  const todayVisits = useTodayVisits();
  const doctorSchedule = doctorsVisits(todayVisits.visits, user?.id ?? '');
  const done = doctorSchedule.filter((v) => v.status === 'Completed').length;
  const examsThisWeek = useExamsThisWeek(user?.id ?? '');
  const records = usePatientCount();
  const recentList = useRecentPatients();
  const recent = recentList.patients;
  // The cards with no panel below to retry them.
  const cards = mergeLoads(loadOf(examsThisWeek), loadOf(records));

  return (
    <>
      <PageHeader
        title={greetingFor(user?.fullName ?? '')}
        description={todayLine}
        actions={<PrintEodButton className={outlineButton} />}
      />
      {cards.error && <ErrorState error={cards.error} onRetry={cards.retry} />}
      <div className="grid gap-3 sm:grid-cols-3 lg:gap-4">
        <StatCard
          label="Today's patients"
          icon={Users}
          value={cardValue(todayVisits, () => String(doctorSchedule.length))}
          inlineNote={loaded(todayVisits) ? `${done} completed` : undefined}
        />
        <StatCard
          label="Examinations"
          icon={Eye}
          value={cardValue(examsThisWeek, () => String(examsThisWeek.data ?? '…'))}
          inlineNote="This week"
        />
        <StatCard
          label="Total records"
          icon={Activity}
          value={cardValue(records, () => String(records.data ?? '…'))}
          inlineNote="Across both branches"
        />
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-5">
        <Panel
          title="Schedule"
          count={loaded(todayVisits) ? doctorSchedule.length : undefined}
          action={
            <Link to="/doctor/schedule" className={textLink}>
              Full schedule
            </Link>
          }
          className="lg:col-span-3"
        >
          <PanelData {...todayVisits}>
            {doctorSchedule.length === 0 && <PanelEmpty>No visits scheduled today</PanelEmpty>}
            <ol>
              {doctorSchedule.map((v) => (
                <ListRow
                  key={v.id}
                  name={v.patient}
                  detail={v.service}
                  time={v.time}
                  status={v.status}
                  current={v.status === 'In exam'}
                />
              ))}
            </ol>
          </PanelData>
        </Panel>
        <Panel
          title="Recent patients"
          action={
            <Link to="/doctor/patients" className={textLink}>
              View all
            </Link>
          }
          className="lg:col-span-2"
        >
          <PanelData {...recentList}>
            {recent?.length === 0 && <PanelEmpty>No patients yet</PanelEmpty>}
            <ul>
              {recent?.map((p) => (
                <ListRow
                  key={p.id}
                  name={p.name}
                  detail={`${p.code} · last visit ${formatLastVisit(p.lastVisit, today)}`}
                />
              ))}
            </ul>
          </PanelData>
        </Panel>
      </div>
    </>
  );
}
