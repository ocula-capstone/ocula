import { Check, CircleAlert } from 'lucide-react';
import { STEPS, SERVICES } from '@/features/appointments/booking';
import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';
import { OptionMenu } from '@/components/OptionMenu';
import { PatientPicker, type PatientChoice } from '@/features/appointments/PatientPicker';
import { CalendarPanel, type DayNote } from '@/components/CalendarPanel';
import { TimeGrid } from '@/features/appointments/TimeGrid';
import { formatDay, from24 } from '@/features/appointments/days';
import { findConflict, VISIT_MINUTES, freeCount, slotTimes } from '@/features/appointments/rules';
import { manilaMinutes } from '@/lib/dates';
import type { Appointment } from '@/types/clinic';

// The three steps down the left, each with what was chosen under it once it is done. A finished
// step can be tapped to go back; the steps ahead cannot be jumped to.
export function BookingStepRail({
  step,
  summaries,
  onGo,
}: {
  step: number;
  summaries: string[];
  onGo: (i: number) => void;
}) {
  return (
    <ol aria-label="Booking steps" className="flex flex-col">
      {STEPS.map((s, i) => {
        const done = i < step;
        const here = i === step;
        const text = (
          <>
            <span className={cn('block text-sm font-semibold', here ? 'text-ink' : 'text-subtle')}>
              {s.title}
            </span>
            {done && summaries[i] && (
              <span className="mt-0.5 block text-[13px] leading-snug text-subtle">
                {summaries[i]}
              </span>
            )}
          </>
        );
        return (
          <li key={s.title} aria-current={here ? 'step' : undefined} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span
                className={cn(
                  'grid size-7 shrink-0 place-items-center rounded-full text-[13px] font-semibold',
                  here && 'bg-brand text-white',
                  done && 'bg-brand-link text-white',
                  !here && !done && 'border border-field-border bg-surface text-subtle',
                )}
              >
                {done ? <Check aria-hidden strokeWidth={3} className="size-3.5" /> : i + 1}
              </span>
              {i < STEPS.length - 1 && (
                <span
                  aria-hidden
                  className={cn('my-1.5 w-px flex-1', done ? 'bg-brand-link' : 'bg-line')}
                />
              )}
            </div>
            <div className={cn('min-w-0 pt-[3px]', i < STEPS.length - 1 && 'pb-6')}>
              {done ? (
                <button
                  type="button"
                  onClick={() => onGo(i)}
                  className="-m-1 rounded-md p-1 text-left outline-none hover:bg-surface focus-visible:ring-2 focus-visible:ring-brand-link"
                >
                  {text}
                  <span className="sr-only">: go back to this step</span>
                </button>
              ) : (
                text
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

// The centred card used both to review before booking and to confirm after: an icon, a heading,
// when, then who and what, then the buttons.
export function AppointmentCard({
  icon,
  title,
  when,
  rows,
  children,
}: {
  icon: ReactNode;
  title: string;
  when: string;
  rows: [string, string][];
  children: ReactNode;
}) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-col items-center gap-6">
      <div className="flex flex-col items-center gap-2 text-center">
        <span className="grid size-14 place-items-center rounded-full bg-brand-link/10 text-brand-link">
          {icon}
        </span>
        <h3 className="mt-1 text-2xl font-bold text-ink">{title}</h3>
        <p className="text-base font-semibold text-brand-text">{when}</p>
      </div>
      <dl className="w-full divide-y divide-line rounded-xl bg-page px-5">
        {rows.map(([name, value]) => (
          <div key={name} className="flex items-baseline justify-between gap-6 py-3 text-sm">
            <dt className="shrink-0 text-subtle">{name}</dt>
            <dd className="text-right font-semibold wrap-break-word text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      {children}
    </div>
  );
}

function Label({ children }: { children: ReactNode }) {
  return <span className="text-sm font-semibold text-ink">{children}</span>;
}

// Step 1 of booking: who the appointment is for, the branch (patients only) and the service.
export function PatientStep({
  patient,
  onPatient,
  locked,
  branchChoices,
  showBranch,
  branch,
  branchName,
  onBranch,
  service,
  onService,
}: {
  patient: PatientChoice | null;
  onPatient: (patient: PatientChoice | null) => void;
  // The patient cannot be changed (a patient booking for themselves, or an appointment being moved).
  locked: boolean;
  branchChoices?: { code: string; name: string }[];
  showBranch: boolean;
  branch: string;
  branchName: string;
  onBranch: (code: string) => void;
  service: string;
  onService: (service: string) => void;
}) {
  return (
    <div className="flex flex-col gap-6">
      <div role="group" aria-label="Patient" className="flex flex-col gap-2">
        <Label>Patient</Label>
        <PatientPicker value={patient} onChange={onPatient} locked={locked} />
      </div>
      {branchChoices && showBranch && (
        <div className="flex flex-col gap-2 sm:max-w-72">
          {/* As wide as the longest branch name, not the whole window. */}
          <Label>Branch</Label>
          <OptionMenu
            bare
            label="Branch"
            summary={branchName || 'Choose a branch'}
            options={branchChoices.map((b) => ({ value: b.code, label: b.name }))}
            selected={[branch]}
            onChange={([b]) => onBranch(b)}
          />
        </div>
      )}
      <div role="group" aria-label="Service" className="flex flex-col gap-2">
        <Label>Service</Label>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {SERVICES.map((sv) => (
            <button
              key={sv}
              type="button"
              aria-pressed={sv === service}
              onClick={() => onService(sv)}
              className={cn(
                'min-h-12 rounded-xl border px-3 py-2 text-center text-[13px] leading-tight outline-none focus-visible:ring-2 focus-visible:ring-brand-link',
                sv === service
                  ? 'border-brand-link/40 bg-brand-link/10 font-semibold text-brand-text'
                  : 'border-line font-medium text-ink hover:bg-page',
              )}
            >
              {sv}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// A padded box for one half of this step, so the calendar and the times each have their own room.
function Pane({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section
      aria-label={label}
      className="flex min-w-0 flex-col gap-5 rounded-xl border border-line p-4 md:p-6"
    >
      {children}
    </section>
  );
}

// Step 2 of booking: a day (with how full each day is), then a time (taken times are shown).
export function DateTimeStep({
  today,
  day,
  onDay,
  time,
  onTime,
  branch,
  who,
  others,
  self,
  conflict,
  error,
}: {
  today: string;
  day: string;
  onDay: (day: string) => void;
  // "HH:MM", or '' while no time is picked.
  time: string;
  onTime: (time: string) => void;
  branch: string;
  // The doctor the appointment is for; null is any doctor.
  who: string | null;
  // Every other appointment (the one being moved is left out by the caller).
  others: Appointment[];
  // A patient booking for themselves cannot pick today's times that have passed.
  self?: boolean;
  conflict?: Appointment;
  error: string;
}) {
  const nowMin = self ? manilaMinutes() : 0;
  const earliestOn = (d: string) => (d === today ? nowMin : 0);
  const freeOn = (d: string) => freeCount(others, branch, d, who, earliestOn(d));
  const open = freeOn(day);
  const taken = slotTimes().filter((t) => findConflict(others, branch, day, t, who)).length;

  // Under each day: "Full", or "N left" when it is nearly full. Anything longer would not fit the cell.
  const dayNote = (d: string): DayNote | null => {
    if (d < today) return null;
    const n = freeOn(d);
    if (n === 0) return { text: 'Full', tone: 'muted' };
    return n <= 3 ? { text: `${n} left`, tone: 'warn' } : null;
  };

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      <Pane label="Date">
        <CalendarPanel
          mode="day"
          future
          today={today}
          focus={day}
          day={day}
          onDay={onDay}
          dayNote={dayNote}
          isDisabled={(d) => d < today || freeOn(d) === 0}
        />
      </Pane>
      <Pane label="Time">
        <div className="flex items-baseline justify-between gap-3">
          <h4 className="text-sm font-semibold text-ink">{formatDay(day)}</h4>
          <p className="text-[13px] text-subtle">
            {open} open · {taken} booked
          </p>
        </div>
        <TimeGrid
          branch={branch}
          day={day}
          doctor={who}
          visits={others}
          value={time}
          onChange={onTime}
          earliest={self && day === today ? nowMin : undefined}
          hideNames={self}
        />
        {conflict && (
          <p role="alert" className="flex items-start gap-2.5 text-sm text-warning-ink">
            <CircleAlert
              aria-hidden
              strokeWidth={2}
              className="mt-px size-5 shrink-0 text-warning"
            />
            <span>
              <strong className="font-bold">{from24(time)} is taken.</strong> Appointments take{' '}
              {VISIT_MINUTES} minutes.
            </span>
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm font-medium text-error">
            {error}
          </p>
        )}
      </Pane>
    </div>
  );
}
