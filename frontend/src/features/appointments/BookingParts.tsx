import { CircleAlert } from 'lucide-react';
import { SERVICES } from '@/features/appointments/booking';
import { formatWeekday } from '@/lib/dates';
import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';
import { OptionMenu } from '@/components/OptionMenu';
import { PatientPicker, type PatientChoice } from '@/features/patients/PatientPicker';
import { CalendarPanel } from '@/components/CalendarPanel';
import type { GridTime } from '@/features/appointments/rules';

function Label({ children }: { children: ReactNode }) {
  return <span className="text-sm font-semibold text-ink">{children}</span>;
}

// Step 1 of booking: who the appointment is for, the branch (when there is a choice) and the service.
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
  // The patient cannot be changed (a patient booking for themselves, or an appointment being
  // moved).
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
      // A card from tablet width; on phones the days and times get the full width instead.
      className="flex min-w-0 flex-col gap-5 md:rounded-xl md:border md:border-line md:p-6"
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
  // A day that cannot be picked (before today).
  isDisabled: (day: string) => boolean;
  times: GridTime[];
  notice?: string;
  // "9:30 AM", or '' while no time is picked.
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
          <h4 className="text-sm font-semibold text-ink">{formatWeekday(day)}</h4>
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
              <strong className="font-bold">{time} is taken.</strong> Pick another time.
            </span>
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm font-medium text-danger-ink">
            {error}
          </p>
        )}
      </Pane>
    </div>
  );
}

// The chosen day's times, several to a row. Free times are plain and one tap; the picked one is
// tinted blue; a taken one is muted and crossed out (not colour alone) and only says "Booked",
// never who has it; a passed one is greyed out. `value` is the picked time ("9:30 AM").
export function TimeGrid({
  times,
  value,
  onChange,
}: {
  times: GridTime[];
  value: string;
  onChange: (value: string) => void;
}) {
  const cell =
    'grid min-h-11 w-full place-items-center rounded-lg border px-0.5 text-[13px] whitespace-nowrap tabular-nums lg:min-h-9';
  return (
    <ul aria-label="Times" className="grid grid-cols-[repeat(auto-fill,minmax(5rem,1fr))] gap-2.5">
      {times.map(({ time, taken, past }) => {
        const on = time === value;
        return (
          <li key={time}>
            {taken && !past ? (
              <p
                title="Booked"
                aria-label={`${time}, booked`}
                className={cn(cell, 'border-transparent bg-page text-subtle line-through')}
              >
                {time}
              </p>
            ) : (
              <button
                type="button"
                disabled={past}
                aria-pressed={on}
                onClick={() => onChange(time)}
                className={cn(
                  cell,
                  'outline-none disabled:pointer-events-none disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-brand-link focus-visible:ring-offset-1',
                  on
                    ? 'border-brand-link/40 bg-brand-link/10 font-semibold text-brand-text'
                    : 'border-line bg-surface font-medium text-ink hover:border-brand/50 hover:bg-page',
                )}
              >
                {time}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
