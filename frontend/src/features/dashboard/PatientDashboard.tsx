import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  CalendarCheck,
  CalendarDays,
  Eye,
  FileText,
  Glasses,
  History,
  IdCard,
  type LucideIcon,
} from 'lucide-react';
import { lightButton, outlineButton, primaryButton, textLink } from '@/components/buttons';
import { PageHeader } from '@/components/PageHeader';
import { Panel } from '@/components/Panel';
import { SelfBookingModal } from '@/features/appointments/SelfBookingModal';
import { useAuth } from '@/features/auth/auth-context';
import { greetingFor } from '@/features/dashboard/summary';
import { cn } from '@/lib/utils';
import { myExams, myNextVisit, myPatientNumber } from '@/mocks/samples';

const EYE_NAME: Record<string, string> = { OD: 'Right', OS: 'Left' };

// The patient's home, top to bottom: their next visit, three facts about them, their latest
// prescription beside their visit history, and the frame finder.
export function PatientDashboard() {
  const { user } = useAuth();
  const latest = myExams.at(0); // undefined until their first exam

  return (
    <>
      <PageHeader
        title={greetingFor(user?.fullName ?? '')}
        description="Here is a summary of your eye health and records."
      />

      <NextVisit />

      <section
        aria-label="Your summary"
        className="grid divide-y divide-line rounded-2xl border border-line bg-surface sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:py-4"
      >
        <Fact
          icon={CalendarCheck}
          label="Total visits"
          value={String(myExams.length)}
          note="Eye exams on record"
        />
        <Fact
          icon={Eye}
          label="Last examination"
          value={latest?.date ?? 'None yet'}
          note={latest ? `${latest.branch} branch` : 'Not examined yet'}
        />
        <Fact
          icon={IdCard}
          label="Patient ID"
          value={myPatientNumber ?? 'Pending'}
          note={myPatientNumber ? 'Give this at the front desk' : 'Given at your first visit'}
        />
      </section>

      <div className="grid items-stretch gap-4 lg:grid-cols-2">
        <Panel title="Latest prescription">
          {latest ? (
            <>
              <p className="text-sm text-subtle">
                {latest.date} · {latest.doctor}
              </p>
              <table className="mt-2 w-full text-right tabular-nums">
                <caption className="sr-only">Eyeglass prescription, {latest.date}</caption>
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
                  {latest.rx.map(({ eye, reading }) => (
                    <tr key={eye} className="border-b border-line last:border-0">
                      <th scope="row" className="py-3 text-left font-semibold text-ink">
                        {EYE_NAME[eye] ?? eye}{' '}
                        <span className="font-normal text-subtle">{eye}</span>
                      </th>
                      {reading.map((value, i) => (
                        <td key={i} className="py-3 text-lg font-semibold text-ink">
                          {value}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 rounded-xl bg-page px-3.5 py-2.5 text-sm text-ink">
                Pupillary distance <strong>{latest.pd}</strong>
              </p>
            </>
          ) : (
            <Empty icon={FileText} title="No prescription yet">
              Your prescription will appear here after your first eye exam.
            </Empty>
          )}
        </Panel>

        <Panel
          title="Visit history"
          action={
            myExams.length > 0 && (
              <Link to="/me/records" className={textLink}>
                Full history
              </Link>
            )
          }
        >
          {myExams.length === 0 ? (
            <Empty icon={History} title="No visits yet">
              Completed visits will be listed here.
            </Empty>
          ) : (
            <ul>
              {myExams.slice(0, 4).map((exam) => (
                <li
                  key={exam.id}
                  className="flex items-center justify-between gap-3 border-b border-line py-2.5 last:border-0"
                >
                  <div>
                    <p className="font-semibold text-ink tabular-nums">{exam.date}</p>
                    <p className="text-sm text-subtle">Eye exam · {exam.doctor}</p>
                  </div>
                  <p className="text-sm text-subtle">{exam.branch}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <section
        aria-labelledby="frame-finder"
        className="flex flex-wrap items-center gap-4 rounded-2xl bg-navy-900 p-5 lg:px-6"
      >
        <IconTile icon={Glasses} className="bg-navy-700 text-brand-on-dark" />
        <div className="min-w-0 flex-1 basis-64">
          <h2 id="frame-finder" className="font-bold text-white">
            Find frames that suit you
          </h2>
          <p className="text-sm text-navy-muted">
            Upload a photo and see matching styles from our catalog.
          </p>
        </div>
        <Link to="/me/frame-finder" className={cn(lightButton, 'w-full sm:w-auto')}>
          Find my frames
        </Link>
      </section>
    </>
  );
}

// The next booked visit, or an invitation to book the first one.
function NextVisit() {
  const v = myNextVisit;
  // The booking window opens right here, so the patient never leaves their dashboard.
  const [booking, setBooking] = useState(false);
  // "Saturday · 10:00 AM" and "DEC", "05" become "Saturday, Dec 5 · 10:00 AM".
  const [weekday, time] = v?.when.split(' · ') ?? [];
  const date = v && `${v.month[0]}${v.month.slice(1).toLowerCase()} ${Number(v.day)}`;

  return (
    <section
      aria-labelledby="next-visit"
      className="flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-linear-to-r from-surface from-55% to-info-soft p-5 lg:gap-5 lg:p-6"
    >
      <IconTile icon={CalendarDays} className="size-14" />
      <div className="min-w-0 flex-1 basis-48">
        <p className="text-xs font-bold tracking-[0.12em] text-brand-text uppercase">Next visit</p>
        <h2 id="next-visit" className="mt-0.5 text-xl font-bold tracking-tight text-ink">
          {v ? v.title : 'No appointment booked'}
        </h2>
        <p className="text-subtle">
          {v
            ? `${weekday}, ${date} · ${time} · ${v.branch}`
            : 'Book your first eye exam. It takes less than a minute.'}
        </p>
      </div>
      {v ? (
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
