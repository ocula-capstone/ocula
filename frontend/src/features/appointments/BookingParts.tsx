import { Check, CircleAlert } from 'lucide-react';
import { STEPS, SERVICES } from '@/features/appointments/booking';
import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';
import { OptionMenu } from '@/components/OptionMenu';
import { PatientPicker, type PatientChoice } from '@/features/appointments/PatientPicker';
import { CalendarPanel, type DayNote } from '@/components/CalendarPanel';
import { TimeGrid } from '@/features/appointments/TimeGrid';
import { formatDay, from24 } from '@/features/appointments/days';
import type { GridTime } from '@/features/appointments/rules';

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

// Step 2 of booking: a day, then a time from `times` (worked out by the booking window). Staff also
// get a Doctor menu (`doctors`); `notice` stands in for the grid while times load or when there are
// none.
export function DateTimeStep({
  today,
  day,
  onDay,
  dayNote,
  isDisabled,
  times,
  notice,
  time,
  onTime,
  doctors,
  doctorId,
  onDoctor,
  conflict,
  error,
}: {
  today: string;
  day: string;
  onDay: (day: string) => void;
  // Under a calendar day: "Full" or "N left" (patient side only).
  dayNote?: (day: string) => DayNote | null;
  isDisabled: (day: string) => boolean;
  times: GridTime[];
  notice?: string;
  // "HH:MM", or '' while no time is picked.
  time: string;
  onTime: (time: string) => void;
  doctors?: { id: string; name: string }[];
  // null is any doctor.
  doctorId?: string | null;
  onDoctor?: (id: string | null) => void;
  // The picked time is no longer free.
  conflict: boolean;
  error: string;
}) {
  const open = times.filter((t) => !t.taken && !t.past).length;
  const taken = times.filter((t) => t.taken && !t.past).length;
  const doctorName = doctors?.find((d) => d.id === doctorId)?.name;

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
          isDisabled={isDisabled}
        />
      </Pane>
      <Pane label="Time">
        {doctors && onDoctor && (
          <div className="flex flex-col gap-2 sm:max-w-72">
            <Label>Doctor</Label>
            <OptionMenu
              bare
              label="Doctor"
              summary={doctorName ?? 'Any doctor'}
              options={[
                { value: '', label: 'Any doctor' },
                ...doctors.map((d) => ({ value: d.id, label: d.name })),
              ]}
              selected={[doctorId ?? '']}
              onChange={([id]) => onDoctor(id || null)}
            />
          </div>
        )}
        <div className="flex items-baseline justify-between gap-3">
          <h4 className="text-sm font-semibold text-ink">{formatDay(day)}</h4>
          {!notice && (
            <p className="text-[13px] text-subtle">
              {open} open · {taken} booked
            </p>
          )}
        </div>
        {notice ? (
          <p aria-live="polite" className="text-sm text-subtle">
            {notice}
          </p>
        ) : (
          <TimeGrid times={times} value={time} onChange={onTime} />
        )}
        {/* The server's own message already says why; one message at a time. */}
        {conflict && !error && (
          <p role="alert" className="flex items-start gap-2.5 text-sm text-warning-ink">
            <CircleAlert
              aria-hidden
              strokeWidth={2}
              className="mt-px size-5 shrink-0 text-warning"
            />
            <span>
              <strong className="font-bold">{from24(time)} is taken.</strong> Pick another time.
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
