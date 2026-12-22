import { CalendarCheck, Check } from 'lucide-react';
import { useState } from 'react';
import { primaryButton, outlineButton } from '@/components/buttons';
import { Modal } from '@/components/Modal';
import { StepWindow, SummaryCard } from '@/components/StepWindow';
import { DateTimeStep, PatientStep } from '@/features/appointments/BookingParts';
import { SERVICES, STEPS, type BookingStart } from '@/features/appointments/booking';
import type { PatientChoice } from '@/features/patients/PatientPicker';
import { useSlotBooking } from '@/features/appointments/useAppointments';
import { useBranch, useBranches } from '@/features/branches/branchContext';
import { formatLongDay, formatWeekday, manilaToday } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { ErrorState } from '@/components/Panel';
import { useAuth } from '@/features/auth/authContext';
import type { Appointment } from '@/types/clinic';

const FULL_SCREEN_ON_PHONES =
  'max-md:top-0 max-md:left-0 max-md:flex max-md:h-dvh max-md:max-h-none max-md:w-screen max-md:max-w-none max-md:translate-none max-md:flex-col max-md:rounded-none max-md:border-0';

// The booking window: books a visit, or moves one (`start.rescheduleId`), in three steps: who and
// what, which day and time, then a review, on the server's free times at the branch picked
// (StaffBookingModal, SelfBookingModal). Mount it only while open so each opening starts fresh.
export function BookingModal({
  start,
  today,
  self,
  branchChoices,
  fallbackBranchId,
  description,
  onClose,
}: {
  start: BookingStart;
  today: string;
  // A patient booking for themselves: their name is fixed and there is no "Book another".
  self?: boolean;
  // The branches to choose between: a patient's, or staff and the admin working at more than one.
  branchChoices?: { id: string; code: string; name: string }[];
  // The branch whose times show when the one picked is not among the choices (staff: the branch
  // being worked in).
  fallbackBranchId?: string;
  description?: string;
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
  // A new visit starts on the time it was opened from (a free-time row). A visit being moved picks
  // a new one: on the server's free times its own time shows as booked.
  const [time, setTime] = useState(start.time && !moving ? start.time : '');
  const [error, setError] = useState('');
  // A visit being moved already has its patient and service, so it opens on the date.
  const [step, setStep] = useState(moving ? 1 : 0);
  const [booked, setBooked] = useState(false);
  const { current } = useBranch();
  const [branch, setBranch] = useState(
    start.branch ?? current?.code ?? branchChoices?.[0]?.code ?? '',
  );
  const branchName = branchChoices?.find((b) => b.code === branch)?.name ?? current?.name ?? '';
  const source = useSlotBooking(
    branchChoices?.find((b) => b.code === branch)?.id ?? fallbackBranchId,
    start,
    { today, day, time, branch },
  );

  const canGo = [Boolean(patient), Boolean(time && !source.conflict), !source.saving][step];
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
    ...(source.who ? ([['Doctor', source.who]] as [string, string][]) : []),
  ];
  const when = `${formatLongDay(day)} · ${time}`;

  async function book() {
    if (!patient || !time) return;
    // The times refreshed while on the review and the pick was taken: back to the times, which say
    // so.
    if (source.conflict) {
      setStep(1);
      return;
    }
    const failed = await source.save(patient, service);
    if (failed) {
      // Taken in the meantime (or the patient is busy then): back to the times.
      setError(failed);
      setStep(1);
    } else {
      setBooked(true);
    }
  }

  function another() {
    setBooked(false);
    setStep(0);
    setTime('');
    setError('');
    source.reset();
    if (!self) setPatient(null);
  }

  return (
    <Modal
      flush
      onClose={onClose}
      title={moving ? 'Reschedule appointment' : 'Book an appointment'}
      description={description}
      compact={booked}
      // The steps fill a phone's screen (a flex column, so Back and Next sit at its bottom).
      className={booked ? 'max-w-120' : `max-w-272 ${FULL_SCREEN_ON_PHONES}`}
    >
      {booked ? (
        <div aria-live="polite" className="px-6 pt-10 pb-6 md:px-8 md:pb-8">
          <SummaryCard
            icon={<Check aria-hidden className="size-7" strokeWidth={2.5} />}
            title={moving ? 'Appointment moved' : 'Appointment booked'}
            subtitle={when}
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
          </SummaryCard>
        </div>
      ) : (
        <StepWindow
          label="Booking steps"
          steps={STEPS}
          step={step}
          onStep={(i) => {
            setStep(i);
            setError('');
          }}
          summaries={[
            [patient?.name, service].filter(Boolean).join(' · '),
            time ? `${formatWeekday(day)} · ${time}` : '',
            '',
          ]}
          canGo={canGo}
          hint={hint}
          onCancel={onClose}
          onFinish={() => void book()}
        >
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
              isDisabled={source.isDisabled}
              times={source.times}
              notice={source.notice}
              time={time}
              onTime={(t) => {
                setTime(t);
                setError('');
              }}
              doctors={source.doctors}
              doctorId={source.doctorId}
              onDoctor={(id) => {
                source.onDoctor?.(id);
                setTime('');
                setError('');
              }}
              conflict={source.conflict}
              error={error}
            />
          )}

          {step === 2 && (
            <SummaryCard
              icon={<CalendarCheck aria-hidden className="size-7" strokeWidth={2} />}
              title="Review and confirm"
              subtitle={when}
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
                {/* Faded while saving, so a slow server never looks like a dead button. */}
                <button
                  type="submit"
                  disabled={source.saving}
                  className={cn(primaryButton, 'w-full')}
                >
                  {moving ? 'Save new time' : 'Book appointment'}
                </button>
              </div>
            </SummaryCard>
          )}
        </StepWindow>
      )}
    </Modal>
  );
}

// A patient booking a new visit for themselves, or moving one of theirs (`visit`), on the server's
// free times at the branch they choose. The server saves a new booking as pending until the clinic
// confirms it.
export function SelfBookingModal({ visit, onClose }: { visit?: Appointment; onClose: () => void }) {
  const { user } = useAuth();
  const { data: branches = [], error, refetch } = useBranches();
  const today = manilaToday();
  // The window opens on the first branch, so it waits for the list (usually already loaded), and
  // says so when it cannot be loaded.
  if (error)
    return (
      <Modal onClose={onClose} title="Book an appointment">
        <ErrorState error={error} onRetry={() => void refetch()} />
      </Modal>
    );
  if (branches.length === 0) return null;
  const patient = user?.fullName ?? '';
  // The server books the signed-in patient whatever id is sent; this one only fills the window.
  const patientId = user?.patientId ?? user?.id ?? '';
  const start: BookingStart = visit
    ? {
        day: visit.day,
        time: visit.time,
        patient,
        patientId,
        branch: visit.branch,
        service: visit.service,
        doctorId: visit.doctorId,
        rescheduleId: visit.id,
      }
    : { patient, patientId, day: today };
  return (
    <BookingModal
      self
      start={start}
      today={today}
      branchChoices={branches}
      description="The clinic will confirm your visit."
      onClose={onClose}
    />
  );
}

// Staff or the admin booking or moving a visit, on the doctors' free times from the server
// (GET /appointments/slots), with a Doctor menu. It starts at the branch being worked in; someone
// who works at both (the admin, or staff at two branches) can pick the other branch. Saving books
// (POST) or moves (PATCH) it.
export function StaffBookingModal({
  start,
  onClose,
}: {
  start: BookingStart;
  onClose: () => void;
}) {
  const { branches, current } = useBranch();
  return (
    <BookingModal
      start={start}
      today={manilaToday()}
      branchChoices={branches.length > 1 ? branches : undefined}
      fallbackBranchId={current?.id}
      onClose={onClose}
    />
  );
}
