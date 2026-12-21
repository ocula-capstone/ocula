import { Activity, Eye, Users } from 'lucide-react';
import { Link } from 'react-router';
import { outlineButton, textLink } from '@/components/buttons';
import { ListRow } from '@/components/ListRow';
import { PageHeader } from '@/components/PageHeader';
import { Panel, PanelData, PanelEmpty } from '@/components/Panel';
import { StatCard } from '@/components/StatCard';
import { doctorsVisits } from '@/features/appointments/rules';
import { useTodayVisits } from '@/features/appointments/useVisits';
import { useAuth } from '@/features/auth/authContext';
import { PrintEodButton } from '@/features/reports/PrintEodButton';
import { cardValue, greetingFor, statValue } from '@/features/dashboard/format';
import { formatLastVisit } from '@/features/patients/format';
import { manilaToday } from '@/lib/dates';
import { useTodayLine } from '@/features/branches/branchContext';
import { useExamsThisWeek } from '@/features/exams/useExams';
import { usePatientCount, useRecentPatients } from '@/features/patients/usePatientList';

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
  const recent = recentList.data;

  return (
    <>
      <PageHeader
        title={greetingFor(user?.fullName ?? '')}
        description={todayLine}
        actions={<PrintEodButton className={outlineButton} />}
      />
      <div className="grid gap-3 sm:grid-cols-3 lg:gap-4">
        <StatCard
          label="Today's patients"
          icon={Users}
          value={cardValue(todayVisits, () => String(doctorSchedule.length))}
          inlineNote={`${done} completed`}
        />
        <StatCard
          label="Examinations"
          icon={Eye}
          value={statValue(examsThisWeek)}
          inlineNote="This week"
        />
        <StatCard
          label="Total records"
          icon={Activity}
          value={statValue(records)}
          inlineNote="Across both branches"
        />
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-5">
        <Panel
          title="Schedule"
          count={doctorSchedule.length}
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
          <PanelData
            isLoading={recentList.isPending}
            error={recentList.error}
            retry={() => void recentList.refetch()}
          >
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
