import { CalendarCheck, Check } from 'lucide-react';
import { useState } from 'react';
import { primaryButton, outlineButton } from '@/components/buttons';
import { Modal } from '@/components/Modal';
import {
  AppointmentCard,
  BookingStepRail,
  DateTimeStep,
  PatientStep,
} from '@/features/appointments/BookingParts';
import { longDay, SERVICES, STEPS, type BookingStart } from '@/features/appointments/booking';
import type { PatientChoice } from '@/features/appointments/PatientPicker';
import { formatDay, from24, to24 } from '@/features/appointments/days';
import { findConflict } from '@/features/appointments/rules';
import { saveBooking, useAppointments } from '@/features/appointments/store';
import { useAuth } from '@/features/auth/auth-context';
import { useBranch } from '@/features/branches/branch-context';
import { manilaToday } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { branches } from '@/mocks/branches';
import type { Appointment } from '@/types/clinic';

// Books a visit, or moves one (`start.rescheduleId`), in three steps: who and what, which day and
// time (with how full each day is, and taken times shown), then a review. Mount it only while open
// so each opening starts fresh.
export function BookingModal({
  start,
  today,
  visits,
  self,
  branchChoices,
  onClose,
}: {
  start: BookingStart;
  today: string;
  // Every visit, so a taken time can be shown and refused before saving.
  visits: Appointment[];
  // A patient booking for themselves: their name is fixed, and times that have passed today
  // cannot be picked.
  self?: boolean;
  // For a patient, who works at no branch: the branches they can choose between.
  branchChoices?: { code: string; name: string }[];
  onClose: () => void;
}) {
  const moving = Boolean(start.rescheduleId);
  // Staff can go straight on to the next booking; a patient, or a visit being moved, is done.
  const bookAnother = !moving && !self;
  const [patient, setPatient] = useState<PatientChoice | null>(
    start.patient ? { id: start.patientId, name: start.patient } : null,
  );
  const [service, setService] = useState(start.service ?? SERVICES[0]);
  const [day, setDay] = useState(start.day);
  const [time, setTime] = useState(start.time ? to24(start.time) : '');
  const [error, setError] = useState('');
  // A visit being moved already has its patient and service, so it opens on the date.
  const [step, setStep] = useState(moving ? 1 : 0);
  const [booked, setBooked] = useState(false);
  const { current } = useBranch();
  const [branch, setBranch] = useState(
    start.branch ?? current?.code ?? branchChoices?.[0]?.code ?? '',
  );

  const others = visits.filter((v) => v.id !== start.rescheduleId);
  // No doctor menu: a new visit is for any doctor, and a visit being moved keeps its own.
  const who = start.doctor ?? null;
  const conflict = time ? findConflict(others, branch, day, from24(time), who) : undefined;
  const branchName = branchChoices?.find((b) => b.code === branch)?.name ?? current?.name ?? '';

  const canGo = [Boolean(patient), Boolean(time && !conflict), true][step];
  const hint =
    step === 0 && !patient
      ? 'Choose a patient to continue.'
      : step === 1 && !time
        ? 'Pick a time to continue.'
        : '';
  const rows: [string, string][] = [
    ['Patient', patient?.name ?? ''],
    ['Service', service],
    ...(branchName ? ([['Branch', branchName]] as [string, string][]) : []),
    ...(who ? ([['Doctor', who]] as [string, string][]) : []),
  ];
  const when = `${longDay(day)} · ${time ? from24(time) : ''}`;

  function book() {
    if (!patient || !time || conflict) return;
    const saved = saveBooking(
      {
        patient: patient.name,
        patientId: patient.id,
        branch,
        service,
        doctor: who,
        day,
        time: from24(time),
      },
      start.rescheduleId,
    );
    if (!saved) {
      setError('That time is already booked. Pick another.');
      setStep(1);
      return;
    }
    setBooked(true);
  }

  function submit(e: React.SyntheticEvent) {
    e.preventDefault();
    if (!canGo) return;
    if (step < STEPS.length - 1) setStep(step + 1);
    else book();
  }

  function another() {
    setBooked(false);
    setStep(0);
    setTime('');
    setError('');
    if (!self) setPatient(null);
  }

  return (
    <Modal
      flush
      open
      onOpenChange={(next) => !next && onClose()}
      title={moving ? 'Reschedule appointment' : 'Book an appointment'}
      description={self ? 'Your visit is confirmed as soon as you book.' : current?.name}
      compact={booked}
      className={booked ? 'max-w-120' : 'max-w-272'}
    >
      {booked ? (
        <div aria-live="polite" className="px-6 pt-10 pb-6 md:px-8 md:pb-8">
          <AppointmentCard
            icon={<Check aria-hidden className="size-7" strokeWidth={2.5} />}
            title={moving ? 'Appointment moved' : 'Appointment booked'}
            when={when}
            rows={rows}
          >
            {/* Staff get two buttons sharing the row; Done alone is a compact button in the middle. */}
            {bookAnother ? (
              <div className="grid w-full gap-2 sm:grid-cols-2">
                <button type="button" onClick={another} className={cn(outlineButton, 'w-full')}>
                  Book another
                </button>
                <button type="button" onClick={onClose} className={cn(primaryButton, 'w-full')}>
                  Done
                </button>
              </div>
            ) : (
              <button type="button" onClick={onClose} className={cn(primaryButton, 'min-w-40')}>
                Done
              </button>
            )}
          </AppointmentCard>
        </div>
      ) : (
        <div className="grid md:grid-cols-[15rem_minmax(0,1fr)]">
          <aside className="hidden border-r border-line bg-page p-6 md:block">
            <BookingStepRail
              step={step}
              onGo={(i) => {
                setStep(i);
                setError('');
              }}
              summaries={[
                [patient?.name, service].filter(Boolean).join(' · '),
                time ? `${formatDay(day)} · ${from24(time)}` : '',
                '',
              ]}
            />
          </aside>
          <form
            onSubmit={submit}
            noValidate
            className="flex min-h-128 min-w-0 flex-col gap-6 p-5 md:p-8"
          >
            <div className="flex gap-1.5 md:hidden" aria-hidden>
              {STEPS.map((st, i) => (
                <span
                  key={st.title}
                  className={cn('h-1 flex-1 rounded-full', i <= step ? 'bg-brand' : 'bg-line')}
                />
              ))}
            </div>
            {step < 2 && (
              <div>
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="text-xl font-bold text-ink">{STEPS[step].title}</h3>
                  <span className="text-[13px] text-subtle md:hidden">
                    {step + 1} of {STEPS.length}
                  </span>
                </div>
                <p className="mt-1 text-sm text-subtle">{STEPS[step].hint}</p>
              </div>
            )}

            {step === 0 && (
              <PatientStep
                patient={patient}
                onPatient={setPatient}
                locked={moving || Boolean(self)}
                branchChoices={branchChoices}
                showBranch={!moving}
                branch={branch}
                branchName={branchName}
                onBranch={(code) => {
                  setBranch(code);
                  setTime('');
                  setError('');
                }}
                service={service}
                onService={setService}
              />
            )}

            {step === 1 && (
              <DateTimeStep
                today={today}
                day={day}
                onDay={(d) => {
                  // A time picked on another day may be taken or already passed on this one.
                  setDay(d);
                  setTime('');
                  setError('');
                }}
                time={time}
                onTime={(t) => {
                  setTime(t);
                  setError('');
                }}
                branch={branch}
                who={who}
                others={others}
                self={self}
                conflict={conflict}
                error={error}
              />
            )}

            {step === 2 && (
              <AppointmentCard
                icon={<CalendarCheck aria-hidden className="size-7" strokeWidth={2} />}
                title="Review and confirm"
                when={when}
                rows={rows}
              >
                <div className="grid w-full grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className={cn(outlineButton, 'w-full')}
                  >
                    Back
                  </button>
                  <button type="submit" className={cn(primaryButton, 'w-full')}>
                    {moving ? 'Save new time' : 'Book appointment'}
                  </button>
                </div>
              </AppointmentCard>
            )}

            {step < 2 && (
              <div className="mt-auto flex items-center justify-between gap-3 border-t border-line pt-5">
                <button
                  type="button"
                  onClick={() => (step === 0 ? onClose() : setStep(step - 1))}
                  className={outlineButton}
                >
                  {step === 0 ? 'Cancel' : 'Back'}
                </button>
                <div className="flex min-w-0 items-center gap-3">
                  {hint && <p className="min-w-0 text-right text-[13px] text-subtle">{hint}</p>}
                  <button
                    type="submit"
                    disabled={!canGo}
                    className={cn(
                      primaryButton,
                      'shrink-0 disabled:pointer-events-none disabled:opacity-50',
                    )}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </form>
        </div>
      )}
    </Modal>
  );
}

// A patient booking a new visit for themselves, or moving one of theirs (`visit`), from any of
// their pages. It fills in who is booking, today and the branches to choose from.
export function SelfBookingModal({ visit, onClose }: { visit?: Appointment; onClose: () => void }) {
  const { user } = useAuth();
  const { visits } = useAppointments();
  const today = manilaToday();
  const patient = user?.fullName ?? '';
  // Visits are matched on the record id, never the name: two patients can share a name.
  const patientId = user?.patientId ?? user?.id ?? '';
  const start: BookingStart = visit
    ? {
        day: visit.day,
        time: visit.time,
        patient,
        patientId,
        branch: visit.branch,
        service: visit.service,
        doctor: visit.doctor,
        rescheduleId: visit.id,
      }
    : { patient, patientId, day: today };
  return (
    <BookingModal
      self
      start={start}
      today={today}
      visits={visits}
      branchChoices={branches}
      onClose={onClose}
    />
  );
}
