import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  CalendarCheck,
  CalendarDays,
  Eye,
  FileText,
  History,
  IdCard,
  type LucideIcon,
} from 'lucide-react';
import { errorMessage } from '@/api/client';
import { outlineButton, primaryButton, textLink } from '@/components/buttons';
import { AddAndPd } from '@/components/Prescriptions';
import { PageHeader } from '@/components/PageHeader';
import { Panel, PanelData } from '@/components/Panel';
import { SelfBookingModal } from '@/features/appointments/BookingModal';
import { useMyVisits } from '@/features/appointments/useAppointments';
import { useAuth } from '@/features/auth/authContext';
import { greetingFor } from '@/features/dashboard/format';
import { cardValue } from '@/lib/useRefresh';
import { useMyExams, useMyPrescriptions } from '@/features/exams/useExams';
import { useMyPatient } from '@/features/patients/usePatientList';
import { codePlace } from '@/lib/format';
import { formatLongDay, formatVisitDate, manilaToday } from '@/lib/dates';
import { cn } from '@/lib/utils';

// The patient's home, top to bottom: their next visit, three facts about them, and their latest
// prescription beside their visit history.
export function PatientDashboard() {
  const { user } = useAuth();
  const { exams, ...load } = useMyExams();
  const { prescriptions, ...rxLoad } = useMyPrescriptions();
  const me = useMyPatient();
  const today = manilaToday();
  const lastExam = exams.at(0); // undefined until their first exam
  const rx = prescriptions.at(0);

  return (
    <>
      <PageHeader
        title={greetingFor(user?.fullName ?? '')}
        description="Here is a summary of your eye health and records."
      />

      <NextVisit />

      <section
        aria-label="Your summary"
        aria-busy={load.isLoading || rxLoad.isLoading || me.isLoading}
        className="grid divide-y divide-line rounded-2xl border border-line bg-surface md:grid-cols-3 md:divide-x md:divide-y-0 md:py-4"
      >
        <Fact
          icon={CalendarCheck}
          label="Total visits"
          value={cardValue(load, () => String(exams.length))}
          note="Eye exams on record"
        />
        <Fact
          icon={Eye}
          label="Last examination"
          value={cardValue(load, () =>
            lastExam ? formatVisitDate(lastExam.day, today) : 'None yet',
          )}
          note={
            lastExam
              ? `${codePlace(lastExam.branch)} branch`
              : load.error
                ? 'Not available'
                : load.isLoading
                  ? ''
                  : 'Not examined yet'
          }
        />
        <Fact
          icon={IdCard}
          label="Patient ID"
          value={me.patient?.code ?? (me.error ? 'Not available' : '…')}
          note={me.error ? errorMessage(me.error) : 'Give this at the front desk'}
        />
      </section>

      <div className="grid items-stretch gap-4 lg:grid-cols-2">
        <Panel title="Latest prescription">
          <PanelData {...rxLoad}>
            {rx ? (
              <>
                <p className="text-sm text-subtle">
                  {[
                    formatVisitDate(rx.day, today),
                    rx.doctor ?? 'Outside prescription',
                    rx.isExpired && 'Expired',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                <table className="mt-2 w-full text-right tabular-nums">
                  <caption className="sr-only">
                    {rx.contactLens ? 'Contact lens' : 'Eyeglass'} prescription,{' '}
                    {formatVisitDate(rx.day, today)}
                  </caption>
                  <thead>
                    <tr className="border-b border-line text-xs text-subtle">
                      <th scope="col" className="pb-2 text-left font-medium">
                        Eye
                      </th>
                      <th scope="col" className="pb-2 font-medium">
                        Sphere
                      </th>
                      <th scope="col" className="pb-2 font-medium">
                        Cylinder
                      </th>
                      <th scope="col" className="pb-2 font-medium">
                        Axis
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {(
                      [
                        ['OD', 'Right', rx.od],
                        ['OS', 'Left', rx.os],
                      ] as const
                    ).map(([eye, name, reading]) => (
                      <tr key={eye} className="border-b border-line last:border-0">
                        <th scope="row" className="py-3 text-left font-semibold text-ink">
                          {/* The eye's name drops on phones so the four columns fit 320px. */}
                          <span className="hidden sm:inline">{name} </span>
                          <span className="font-normal text-subtle">{eye}</span>
                        </th>
                        {reading.map((value, i) => (
                          <td key={i} className="py-3 font-semibold text-ink sm:text-lg">
                            {value}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                <AddAndPd add={rx.add} pd={rx.pd} notes={rx.notes} />
              </>
            ) : (
              <Empty icon={FileText} title="No prescription yet">
                Your prescription will appear here after your first eye exam.
              </Empty>
            )}
          </PanelData>
        </Panel>

        <Panel
          title="Visit history"
          action={
            exams.length > 0 && (
              <Link to="/me/records" className={textLink}>
                Full history
              </Link>
            )
          }
        >
          <PanelData {...load}>
            {exams.length === 0 ? (
              <Empty icon={History} title="No visits yet">
                Completed visits will be listed here.
              </Empty>
            ) : (
              <ul>
                {exams.slice(0, 4).map((exam) => (
                  <li
                    key={exam.id}
                    className="flex items-center justify-between gap-3 border-b border-line py-2.5 last:border-0"
                  >
                    <div>
                      <p className="font-semibold text-ink tabular-nums">
                        {formatVisitDate(exam.day, today)}
                      </p>
                      <p className="text-sm text-subtle">Eye exam · {exam.doctor}</p>
                    </div>
                    <p className="text-sm text-subtle">{codePlace(exam.branch)}</p>
                  </li>
                ))}
              </ul>
            )}
          </PanelData>
        </Panel>
      </div>
    </>
  );
}

// The soonest upcoming visit from the server (GET /me/appointments), or an invitation to book one.
function NextVisit() {
  const { upcoming, isLoading, error, retry } = useMyVisits();
  // The server sends upcoming visits soonest first.
  const v = upcoming[0];
  // The booking window opens right here, so the patient never leaves their dashboard.
  const [booking, setBooking] = useState(false);
  const title = v
    ? v.service
    : isLoading
      ? 'Checking your appointments…'
      : error
        ? 'Could not load your appointments'
        : 'No appointment booked';
  const line = v
    ? [
        formatLongDay(v.day),
        v.time,
        codePlace(v.branch),
        v.status === 'Pending' && 'Waiting for the clinic to confirm',
      ]
        .filter(Boolean)
        .join(' · ')
    : error
      ? errorMessage(error)
      : 'Book your eye exam. It takes less than a minute.';

  return (
    <section
      aria-labelledby="next-visit"
      className="flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-linear-to-r from-surface from-55% to-info-soft p-5 lg:gap-5 lg:p-6"
    >
      <IconTile icon={CalendarDays} className="size-14" />
      <div className="min-w-0 flex-1 basis-48">
        <p className="text-xs font-bold tracking-[0.12em] text-brand-text uppercase">Next visit</p>
        <h2 id="next-visit" className="mt-0.5 text-xl font-bold tracking-tight text-ink">
          {title}
        </h2>
        {!isLoading && <p className="text-subtle">{line}</p>}
      </div>
      {isLoading ? null : error && !v ? (
        <button type="button" onClick={retry} className={cn(outlineButton, 'w-full sm:w-auto')}>
          Try again
        </button>
      ) : v ? (
        <Link to="/me/appointments" className={cn(outlineButton, 'w-full sm:w-auto')}>
          Reschedule or cancel
        </Link>
      ) : (
        <button
          type="button"
          onClick={() => setBooking(true)}
          className={cn(primaryButton, 'w-full sm:w-auto')}
        >
          Book an appointment
        </button>
      )}
      {booking && <SelfBookingModal onClose={() => setBooking(false)} />}
    </section>
  );
}

function IconTile({ icon: Icon, className }: { icon: LucideIcon; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-11 shrink-0 place-items-center rounded-xl bg-neutral-soft text-ink',
        className,
      )}
    >
      <Icon className="size-5" strokeWidth={1.8} />
    </span>
  );
}

function Fact({
  icon,
  label,
  value,
  note,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  note: string;
}) {
  return (
    <div className="flex items-center gap-3.5 px-4 py-3.5 sm:px-5 sm:py-1">
      <IconTile icon={icon} />
      <div className="min-w-0">
        <p className="text-xs font-medium text-subtle">{label}</p>
        <p className="truncate text-xl font-bold text-ink tabular-nums">{value}</p>
        <p className="text-xs text-subtle">{note}</p>
      </div>
    </div>
  );
}

// An empty card: a quiet icon, what is missing, and when it will appear.
function Empty({
  icon,
  title,
  children,
}: {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-4 py-8 text-center">
      <IconTile icon={icon} className="rounded-full" />
      <p className="mt-3 font-semibold text-ink">{title}</p>
      <p className="mt-0.5 max-w-[34ch] text-sm text-subtle">{children}</p>
    </div>
  );
}
