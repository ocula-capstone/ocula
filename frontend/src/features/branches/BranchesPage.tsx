import { useState } from 'react';
import { Link } from 'react-router';
import { errorMessage } from '@/api/client';
import { outlineButton, primaryButton, rowAction } from '@/components/buttons';
import { ErrorState, Loading, Panel, PanelEmpty } from '@/components/Panel';
import { FormCheck, FormError, FormField, FormSelect, FormTextArea } from '@/components/FormField';
import { ConfirmDialog, Modal, ModalFooter } from '@/components/Modal';
import { PageHeader } from '@/components/PageHeader';
import { from24 } from '@/features/appointments/rules';
import { useBranches } from '@/features/branches/branchContext';
import type { Doctor } from '@/api/schedules';
import { branchDoctorsIn, branchesOf, doctorInWords } from '@/features/branches/rules';
import {
  useDoctors,
  useDoctorsOn,
  useSetDoctorsIn,
  type DoctorsOn,
} from '@/features/branches/useDoctorsIn';
import { formatWeekday, manilaToday } from '@/lib/dates';
import type { Branch } from '@/types/clinic';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { updateBranch } from '@/api/branches';
import { handleSubmitError, optionalText } from '@/lib/formErrors';
import { showUndo } from '@/lib/undoToast';
import { useRefresh } from '@/lib/useRefresh';

// The admin's branches: each one's address and phone, whether patients may book it in the app, and
// when it closes (visits not checked in by then become no-shows). Edit changes them. On top, who
// is in on the day picked (today first): both doctors, or one of them (the other's booked visits
// move to them); each branch then shows its doctors that day.
export function BranchesPage() {
  const { data: branches = [], isPending, error, refetch } = useBranches();
  const [editing, setEditing] = useState<Branch | null>(null);
  const [day, setDay] = useState(manilaToday());
  const on = useDoctorsOn(day);
  return (
    <>
      <PageHeader
        title="Branches"
        description="Each branch's details, online booking, closing time and doctors in."
      />
      <DoctorsInDay setDay={setDay} on={on} />
      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : (
        <Panel title="Branches" count={isPending ? undefined : branches.length}>
          {isPending && <Loading className="px-2 py-3">Loading the branches…</Loading>}
          {!isPending && branches.length === 0 && <PanelEmpty>No branches yet.</PanelEmpty>}
          <ul className="divide-y divide-line">
            {branches.map((b) => {
              const rows = branchDoctorsIn(b.id, on.hours, on.changes);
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
                      {on.error
                        ? '—'
                        : on.isLoading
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

// What happened at each branch after a change of who is in.
function BranchResults({ results }: { results: { branch: string; text: string }[] }) {
  return (
    <ul className="space-y-1 text-sm">
      {results.map((r, i) => (
        <li key={i}>
          <span className="font-semibold text-ink">{r.branch}:</span> {r.text}
        </li>
      ))}
    </ul>
  );
}

const BOTH = 'both';

// Who is in on the day picked, for the whole clinic: both doctors, or one of them (read from the
// day's saved changes). Picking a doctor asks first; "Both doctors" puts the visits back, and says
// per branch if one could not be put back.
function DoctorsInDay({ setDay, on }: { setDay: (day: string) => void; on: DoctorsOn }) {
  const doctors = useDoctors();
  const set = useSetDoctorsIn();
  const [asking, setAsking] = useState<Doctor | null>(null);
  const value = on.changes[0]?.optometrist.id ?? BOTH;
  return (
    <div className="space-y-3 rounded-2xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-end gap-4">
        <div className="w-44">
          <FormField
            label="Doctors in on"
            name="doctors-day"
            type="date"
            min={manilaToday()}
            value={on.day}
            onChange={(e) => e.target.value >= manilaToday() && setDay(e.target.value)}
          />
        </div>
        {on.error ? (
          <ErrorState error={on.error} onRetry={on.retry} />
        ) : (
          <div className="w-56">
            <FormSelect
              label="Doctors in"
              name="doctors-in"
              value={value}
              disabled={set.isPending || on.isLoading}
              onChange={(e) => {
                const picked = e.target.value;
                if (picked === value) return;
                if (picked === BOTH) set.mutate({ on, inDoctor: null, away: null, reason: '' });
                else setAsking(doctors.find((d) => d.id === picked) ?? null);
              }}
            >
              <option value={BOTH}>Both doctors</option>
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.fullName}
                </option>
              ))}
            </FormSelect>
          </div>
        )}
      </div>
      {set.data?.some((r) => r.failed) && <BranchResults results={set.data} />}
      {set.error && <FormError message={errorMessage(set.error)} />}
      {asking && (
        <OneDoctorInDialog
          on={on}
          inDoctor={asking}
          // The clinic has two doctors: the one not picked is away.
          away={doctors.find((d) => d.id !== asking.id) ?? null}
          onClose={() => setAsking(null)}
        />
      )}
    </div>
  );
}

// Asks before one doctor is in without the other: the other's booked visits that day move to them
// at the same times, at each branch, and the patients are told. Says so up front when the other is
// not scheduled that day; afterwards, says what happened at each branch whenever something was
// undone first or a branch was refused (it stays as it was).
function OneDoctorInDialog({
  on,
  inDoctor,
  away,
  onClose,
}: {
  on: DoctorsOn;
  inDoctor: Doctor;
  away: Doctor | null;
  onClose: () => void;
}) {
  const set = useSetDoctorsIn();
  const [reason, setReason] = useState('');
  const branches = away ? branchesOf(away, on.hours) : [];
  if (set.data && (set.data.some((r) => r.failed) || on.changes.length > 0))
    return (
      <Modal title="Doctors in changed" onClose={onClose}>
        <BranchResults results={set.data} />
        <ModalFooter>
          {set.data.some((r) => r.failed) && (
            // Move the clashing visits there, then try again.
            <Link to="/admin/appointments" className={outlineButton}>
              Open Appointments
            </Link>
          )}
          <button type="button" onClick={onClose} className={primaryButton}>
            Done
          </button>
        </ModalFooter>
      </Modal>
    );
  return (
    <ConfirmDialog
      title={`${inDoctor.fullName} in?`}
      description={
        branches.length === 0
          ? `${away?.fullName ?? 'The other doctor'} is not scheduled on ${formatWeekday(on.day)}: there are no visits to move.`
          : `On ${formatWeekday(on.day)}, ${away?.fullName}'s booked visits move to ${inDoctor.fullName} at the same times, at ${branches.map((b) => b.name).join(' and ')}, and the patients are told.`
      }
      confirmLabel={set.isPending ? 'Saving…' : 'Change doctors'}
      disabled={set.isPending || branches.length === 0}
      onConfirm={() =>
        set.mutate(
          { on, inDoctor, away, reason: reason.trim() },
          {
            onSuccess: (results) => {
              if (!results.some((r) => r.failed) && on.changes.length === 0) onClose();
            },
          },
        )
      }
      onClose={onClose}
    >
      {branches.length > 0 && (
        <FormField
          label="Reason (optional)"
          name="change-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      )}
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

// The Edit branch form: its checks, with the server's limits and wording, and its submit. The
// window above only lays it out.

const branchSchema = z.object({
  name: z.string().trim().min(1, 'Enter the branch name.').max(120, 'Use 120 characters or fewer'),
  address: optionalText(300),
  phone: optionalText(40),
  // The time box gives "17:00".
  closingTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 17:00.'),
  onlineBookingEnabled: z.boolean(),
});
type BranchInput = z.input<typeof branchSchema>;
type BranchValues = z.output<typeof branchSchema>;
const FIELDS = Object.keys(branchSchema.shape) as (keyof BranchInput)[];

// Saves the branch (PATCH /branches/:id), refreshes every screen that lists branches, then
// `onSaved`.
function useBranchForm(branch: Branch, onSaved: () => void) {
  const refresh = useRefresh('branch');
  const [formError, setFormError] = useState('');
  const form = useForm<BranchInput, unknown, BranchValues>({
    resolver: zodResolver(branchSchema),
    mode: 'onTouched',
    defaultValues: {
      name: branch.name,
      address: branch.address ?? '',
      phone: branch.phone ?? '',
      closingTime: branch.closingTime,
      onlineBookingEnabled: branch.onlineBookingEnabled,
    },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError('');
    try {
      await updateBranch(branch.id, values);
      await refresh();
      showUndo(`${values.name} saved`);
      onSaved();
    } catch (err) {
      handleSubmitError(err, { setError: form.setError, setFormError, fields: FIELDS });
    }
  });

  return { ...form, formError, onSubmit };
}
