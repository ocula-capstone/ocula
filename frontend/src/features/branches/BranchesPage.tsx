import { useState } from 'react';
import { errorMessage } from '@/api/client';
import { outlineButton, primaryButton, rowAction } from '@/components/buttons';
import { ErrorState } from '@/components/EmptyState';
import { FormCheck, FormError, FormField, FormSelect, FormTextArea } from '@/components/FormField';
import { ConfirmDialog, Modal, ModalFooter } from '@/components/Modal';
import { PageHeader } from '@/components/PageHeader';
import { Panel, PanelEmpty } from '@/components/Panel';
import { from24 } from '@/features/appointments/days';
import { useBranches } from '@/features/branches/branchContext';
import { useBranchForm } from '@/features/branches/forms';
import { awayOn, doctorInWords } from '@/features/branches/rules';
import {
  branchDoctorsIn,
  useDay,
  useDoctors,
  useSetDoctorsIn,
} from '@/features/branches/useDoctorsIn';
import { plural } from '@/lib/format';
import { formatWeekday, manilaToday } from '@/lib/dates';
import type { Branch } from '@/types/branch';

type Doctor = { id: string; fullName: string };

// The admin's branches: each one's address and phone, whether patients may book it in the app, and
// when it closes (visits not checked in by then become no-shows). Edit changes them. On top, who
// is in on the day picked (today first): both doctors, or only one (the other's booked visits move
// to them); each branch then shows its doctors that day.
export function BranchesPage() {
  const { data: branches = [], isPending, error, refetch } = useBranches();
  const [editing, setEditing] = useState<Branch | null>(null);
  const [day, setDay] = useState(manilaToday());
  const today = useDay(day);
  return (
    <>
      <PageHeader
        title="Branches"
        description="Each branch's details, online booking, closing time and doctors in."
      />
      <DoctorsInDay day={day} setDay={setDay} today={today} />
      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : (
        <Panel title="Branches" count={branches.length}>
          {isPending && <PanelEmpty>Loading the branches…</PanelEmpty>}
          {!isPending && branches.length === 0 && <PanelEmpty>No branches yet.</PanelEmpty>}
          <ul className="divide-y divide-line">
            {branches.map((b) => {
              const rows = branchDoctorsIn(b.id, today);
              return (
                <li key={b.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 px-2 py-3">
                  <div className="min-w-0 flex-1 text-[13px] text-subtle">
                    <p className="text-sm font-medium text-ink">
                      {b.name} <span className="font-normal text-subtle">· {b.code}</span>
                    </p>
                    <p>{b.address ?? 'No address yet'}</p>
                    <p>{b.phone ?? 'No phone yet'}</p>
                    <p>
                      Online booking {b.onlineBookingEnabled ? 'on' : 'off'} · Closes at{' '}
                      {from24(b.closingTime)}
                    </p>
                    <p className="mt-2 text-ink">
                      {formatWeekday(day)}:{' '}
                      {today.isLoading
                        ? 'Loading…'
                        : rows.length === 0
                          ? 'No doctor scheduled'
                          : rows.map(doctorInWords).join(' · ')}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Edit ${b.name}`}
                    onClick={() => setEditing(b)}
                    className={rowAction}
                  >
                    Edit
                  </button>
                </li>
              );
            })}
          </ul>
        </Panel>
      )}
      {editing && <BranchDialog branch={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

// Who is in on the day picked, for the whole clinic: both doctors, or one of them. Picking a doctor
// asks first; "Both doctors" puts the away doctor's visits back.
function DoctorsInDay({
  day,
  setDay,
  today,
}: {
  day: string;
  setDay: (day: string) => void;
  today: ReturnType<typeof useDay>;
}) {
  const doctors = useDoctors();
  const set = useSetDoctorsIn();
  const [asking, setAsking] = useState<Doctor | null>(null);
  const away = awayOn(today.changes);
  const options = ['Both doctors', ...doctors.map((d) => d.fullName)];
  const value = away ? (doctors.find((d) => d.id !== away.id)?.fullName ?? '') : 'Both doctors';
  return (
    <div className="flex flex-wrap items-end gap-4 rounded-2xl border border-line bg-surface p-4">
      <div className="w-44">
        <FormField
          label="Doctors in on"
          name="doctors-day"
          type="date"
          min={manilaToday()}
          value={day}
          onChange={(e) => e.target.value && setDay(e.target.value)}
        />
      </div>
      {today.error ? (
        <ErrorState error={today.error} onRetry={today.retry} />
      ) : (
        <div className="w-56">
          <FormSelect
            label="Doctors in"
            name="doctors-in"
            value={value}
            disabled={set.isPending}
            onChange={(e) => {
              const picked = e.target.value;
              if (picked === value || set.isPending) return;
              if (picked === 'Both doctors')
                set.mutate({
                  day,
                  away: null,
                  inDoctor: null,
                  hours: today.hours,
                  changes: today.changes,
                  reason: '',
                });
              else setAsking(doctors.find((d) => d.fullName === picked) ?? null);
            }}
          >
            {options.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </FormSelect>
        </div>
      )}
      {set.error && <FormError message={errorMessage(set.error)} />}
      {asking && (
        <OneDoctorInDialog
          day={day}
          inDoctor={asking}
          away={doctors.find((d) => d.id !== asking.id) ?? null}
          today={today}
          onClose={() => setAsking(null)}
        />
      )}
    </div>
  );
}

// Asks before one doctor is in without the other: the other's booked visits that day move to them at the same
// times, at each branch, and the patients are told. Then says what happened at each branch: a
// branch the server refuses (the doctor in already has visits then) stays as it was.
function OneDoctorInDialog({
  day,
  inDoctor,
  away,
  today,
  onClose,
}: {
  day: string;
  inDoctor: Doctor;
  away: Doctor | null;
  today: ReturnType<typeof useDay>;
  onClose: () => void;
}) {
  const set = useSetDoctorsIn();
  const [reason, setReason] = useState('');
  if (set.data && set.data.some((r) => r.refused))
    return (
      <Modal title="Not every visit moved" onClose={onClose}>
        <ul className="space-y-2 text-sm">
          {set.data.map((r) => (
            <li key={r.branch}>
              <span className="font-semibold text-ink">{r.branch}:</span>{' '}
              {r.refused ?? `${plural(r.moved ?? 0, 'visit')} moved`}
            </li>
          ))}
        </ul>
        <ModalFooter>
          <button type="button" onClick={onClose} className={primaryButton}>
            Done
          </button>
        </ModalFooter>
      </Modal>
    );
  return (
    <ConfirmDialog
      title={`${inDoctor.fullName} in?`}
      description={`On ${formatWeekday(day)}, ${away?.fullName ?? 'the other doctor'}'s booked visits move to ${inDoctor.fullName} at the same times, at each branch, and the patients are told.`}
      confirmLabel={set.isPending ? 'Saving…' : 'Change doctors'}
      disabled={set.isPending || !away}
      onConfirm={() =>
        set.mutate(
          {
            day,
            away,
            inDoctor,
            hours: today.hours,
            changes: today.changes,
            reason: reason.trim(),
          },
          {
            onSuccess: (results) => {
              if (!results.some((r) => r.refused)) onClose();
            },
          },
        )
      }
      onClose={onClose}
    >
      <FormField
        label="Reason (optional)"
        name="change-reason"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      {set.error && <FormError message={errorMessage(set.error)} />}
    </ConfirmDialog>
  );
}

// Edit one branch. Mount it only while open.
function BranchDialog({ branch, onClose }: { branch: Branch; onClose: () => void }) {
  const {
    register,
    watch,
    setValue,
    onSubmit,
    formError,
    formState: { errors, isSubmitting },
  } = useBranchForm(branch, onClose);
  return (
    <Modal title="Edit branch" description={branch.code} onClose={onClose}>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <FormError message={formError} />
        <FormField label="Name" error={errors.name?.message} {...register('name')} />
        <FormTextArea label="Address" error={errors.address?.message} {...register('address')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label="Phone"
            type="tel"
            inputMode="tel"
            error={errors.phone?.message}
            {...register('phone')}
          />
          <FormField
            label="Closing time"
            type="time"
            error={errors.closingTime?.message}
            {...register('closingTime')}
          />
        </div>
        <p className="text-[13px] text-subtle">
          Visits not checked in by the closing time become no-shows.
        </p>
        <FormCheck
          label="Patients can book this branch in the app"
          checked={watch('onlineBookingEnabled')}
          onChange={(on) => setValue('onlineBookingEnabled', on)}
        />
        <ModalFooter>
          <button type="button" onClick={onClose} className={outlineButton}>
            Cancel
          </button>
          <button type="submit" disabled={isSubmitting} className={primaryButton}>
            {isSubmitting ? 'Saving…' : 'Save'}
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
