import { Plus } from 'lucide-react';
import { useState } from 'react';
import { outlineButton, primaryButton, rowAction } from '@/components/buttons';
import { ErrorState, Loading, Panel, PanelEmpty } from '@/components/Panel';
import { FormError, FormField, FormSelect } from '@/components/FormField';
import { ConfirmDialog, Modal, ModalFooter } from '@/components/Modal';
import { PageHeader } from '@/components/PageHeader';
import { from24 } from '@/features/appointments/rules';
import { useBranches } from '@/features/branches/branchContext';
import {
  DAY_NAMES,
  SLOT_LENGTHS,
  useDoctorChoices,
  useDoctorHours,
  useRemoveHours,
} from '@/features/schedules/useDoctorHours';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { createSchedule, updateSchedule, type DoctorHours, type HoursInput } from '@/api/schedules';
import { handleSubmitError } from '@/lib/formErrors';
import { showUndo } from '@/lib/undoToast';
import { useRefresh } from '@/lib/useRefresh';

// Each doctor's weekly hours per branch (admin and staff), which set the bookable times; one-day
// changes are Doctors in on Branches.
export function DoctorHoursPage() {
  const { hours, isLoading, error, retry } = useDoctorHours();
  const branchList = useBranches();
  const branches = branchList.data ?? [];
  const remove = useRemoveHours();
  const [open, setOpen] = useState<{ editing?: DoctorHours } | null>(null);
  const [removing, setRemoving] = useState<DoctorHours | null>(null);
  const sorted = [...hours].sort(
    (a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime),
  );

  return (
    <>
      <PageHeader
        title="Doctor hours"
        description="Each doctor's regular weekly hours: the free booking times come from these."
        actions={
          <button type="button" onClick={() => setOpen({})} className={primaryButton}>
            <Plus aria-hidden className="size-4" />
            Add hours
          </button>
        }
      />
      {error || branchList.error ? (
        <ErrorState
          error={error ?? branchList.error}
          onRetry={() => {
            retry();
            void branchList.refetch();
          }}
        />
      ) : branchList.isPending ? (
        <Loading>Loading the branches…</Loading>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {branches.map((b) => {
            const rows = sorted.filter((h) => h.branch.id === b.id);
            return (
              <Panel key={b.id} title={b.name} count={rows.length}>
                {isLoading && <Loading className="px-2 py-3">Loading the hours…</Loading>}
                {!isLoading && rows.length === 0 && <PanelEmpty>No hours yet.</PanelEmpty>}
                <ul className="divide-y divide-line">
                  {rows.map((h) => (
                    <li
                      key={h.id}
                      className="flex flex-wrap items-center gap-x-4 gap-y-2 px-2 py-3"
                    >
                      <div className="min-w-0 flex-1 basis-56 text-sm">
                        <p className="font-medium text-ink">
                          {DAY_NAMES[h.dayOfWeek]} · {h.optometrist.fullName}
                        </p>
                        <p className="text-[13px] text-subtle">
                          {from24(h.startTime)} – {from24(h.endTime)} · {h.slotMinutes}-minute
                          visits
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label={`Edit ${DAY_NAMES[h.dayOfWeek]} ${h.optometrist.fullName} ${from24(h.startTime)}`}
                        onClick={() => setOpen({ editing: h })}
                        className={rowAction}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${DAY_NAMES[h.dayOfWeek]} ${h.optometrist.fullName} ${from24(h.startTime)}`}
                        onClick={() => setRemoving(h)}
                        className={rowAction}
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              </Panel>
            );
          })}
        </div>
      )}
      {open && <HoursDialog editing={open.editing} onClose={() => setOpen(null)} />}
      {removing && (
        <ConfirmDialog
          title="Remove these hours?"
          description={`${removing.optometrist.fullName}, ${DAY_NAMES[removing.dayOfWeek]} ${from24(removing.startTime)} – ${from24(removing.endTime)} at ${removing.branch.name}. Visits already booked stay; no new ones can be booked then.`}
          confirmLabel={remove.isPending ? 'Removing…' : 'Remove'}
          disabled={remove.isPending}
          onConfirm={() => remove.mutate(removing.id, { onSuccess: () => setRemoving(null) })}
          onClose={() => setRemoving(null)}
        />
      )}
    </>
  );
}

// Add hours, or edit one row of them. Mount it only while open.
function HoursDialog({ editing, onClose }: { editing?: DoctorHours; onClose: () => void }) {
  const {
    register,
    onSubmit,
    formError,
    formState: { errors, isSubmitting },
  } = useHoursForm(editing, onClose);
  const doctors = useDoctorChoices();
  const branches = useBranches().data ?? [];
  return (
    <Modal title={editing ? 'Edit hours' : 'Add hours'} onClose={onClose}>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <FormError message={formError} />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormSelect
            label="Doctor"
            error={errors.optometristId?.message}
            {...register('optometristId')}
          >
            <option value="">Choose a doctor</option>
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.fullName}
              </option>
            ))}
          </FormSelect>
          <FormSelect label="Branch" error={errors.branchId?.message} {...register('branchId')}>
            <option value="">Choose a branch</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </FormSelect>
          <FormSelect label="Day" error={errors.dayOfWeek?.message} {...register('dayOfWeek')}>
            {DAY_NAMES.map((name, i) => (
              <option key={name} value={i}>
                {name}
              </option>
            ))}
          </FormSelect>
          <FormSelect
            label="Each visit"
            error={errors.slotMinutes?.message}
            {...register('slotMinutes')}
          >
            {SLOT_LENGTHS.map((m) => (
              <option key={m} value={m}>
                {m} minutes
              </option>
            ))}
          </FormSelect>
          <FormField
            label="From"
            type="time"
            error={errors.startTime?.message}
            {...register('startTime')}
          />
          <FormField
            label="To"
            type="time"
            error={errors.endTime?.message}
            {...register('endTime')}
          />
        </div>
        <ModalFooter>
          <button type="button" onClick={onClose} className={outlineButton}>
            Cancel
          </button>
          <button type="submit" disabled={isSubmitting} className={primaryButton}>
            {isSubmitting ? 'Saving…' : editing ? 'Save' : 'Add hours'}
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

// The Add hours / Edit hours form: its checks, with the server's rules and wording, and its submit.
// The window above only lays it out.

const clock = (message: string) => z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, message);
const hoursSchema = z
  .object({
    optometristId: z.string().min(1, 'Choose the optometrist.'),
    branchId: z.string().min(1, 'Choose a branch.'),
    dayOfWeek: z.coerce.number().int().min(0).max(6),
    startTime: clock('Use a time like 09:00.'),
    endTime: clock('Use a time like 17:00.'),
    slotMinutes: z.coerce
      .number()
      .refine((n) => SLOT_LENGTHS.includes(n), 'Choose 15, 20, 30, 45 or 60 minutes.'),
  })
  .refine((h) => h.endTime > h.startTime, { path: ['endTime'], message: 'End after the start.' });
type HoursFormInput = z.input<typeof hoursSchema>;
const FIELDS: (keyof HoursFormInput)[] = [
  'optometristId',
  'branchId',
  'dayOfWeek',
  'startTime',
  'endTime',
  'slotMinutes',
];

// Saves new hours (POST /schedules) or changes (PATCH /schedules/:id), refreshes the hours and
// the free booking times, then `onSaved`. An overlap shows at the top of the form.
function useHoursForm(editing: DoctorHours | undefined, onSaved: () => void) {
  const refresh = useRefresh('hours');
  const [formError, setFormError] = useState('');
  const form = useForm<HoursFormInput, unknown, HoursInput>({
    resolver: zodResolver(hoursSchema),
    mode: 'onTouched',
    defaultValues: {
      optometristId: editing?.optometrist.id ?? '',
      branchId: editing?.branch.id ?? '',
      dayOfWeek: editing?.dayOfWeek ?? 1,
      startTime: editing?.startTime ?? '09:00',
      endTime: editing?.endTime ?? '17:00',
      slotMinutes: editing?.slotMinutes ?? 30,
    },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError('');
    try {
      if (editing) await updateSchedule(editing.id, values);
      else await createSchedule(values);
      await refresh();
      showUndo(editing ? 'Hours saved' : 'Hours added');
      onSaved();
    } catch (err) {
      handleSubmitError(err, { setError: form.setError, setFormError, fields: FIELDS });
    }
  });

  return { ...form, formError, onSubmit };
}
