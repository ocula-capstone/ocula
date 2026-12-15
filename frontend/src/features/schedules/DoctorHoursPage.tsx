import { Plus } from 'lucide-react';
import { useState } from 'react';
import type { DoctorHours } from '@/api/schedules';
import { outlineButton, primaryButton, rowAction } from '@/components/buttons';
import { ErrorState } from '@/components/EmptyState';
import { FormError, FormField, FormSelect } from '@/components/FormField';
import { ConfirmDialog, Modal, ModalFooter } from '@/components/Modal';
import { PageHeader } from '@/components/PageHeader';
import { Panel, PanelEmpty } from '@/components/Panel';
import { from24 } from '@/features/appointments/days';
import { useBranches } from '@/features/branches/branchContext';
import { DAY_NAMES, SLOT_LENGTHS } from '@/features/schedules/format';
import { useHoursForm } from '@/features/schedules/forms';
import { useDoctorHours, useRemoveHours } from '@/features/schedules/useDoctorHours';
import { useUsers } from '@/features/users/useUsers';

// The doctors' regular weekly hours at each branch: they decide the free times patients and staff
// can book. Add, edit or remove; hours may not overlap the same doctor's at that branch that day.
// A one-day change of who is in is on Branches (Doctors in).
export function DoctorHoursPage() {
  const { hours, isLoading, error, retry } = useDoctorHours();
  const branches = useBranches().data ?? [];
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
      {error ? (
        <ErrorState error={error} onRetry={retry} />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {branches.map((b) => {
            const rows = sorted.filter((h) => h.branch.id === b.id);
            return (
              <Panel key={b.id} title={b.name} count={rows.length}>
                {isLoading && <PanelEmpty>Loading the hours…</PanelEmpty>}
                {!isLoading && rows.length === 0 && <PanelEmpty>No hours yet.</PanelEmpty>}
                <ul className="divide-y divide-line">
                  {rows.map((h) => (
                    <li
                      key={h.id}
                      className="flex flex-wrap items-center gap-x-4 gap-y-2 px-2 py-3"
                    >
                      <div className="min-w-0 flex-1 text-sm">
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
  // Active optometrist accounts, and anyone who already has hours (so an edit always shows them).
  const accounts = useUsers('optometrist', '').users.filter((u) => u.isActive);
  const { hours } = useDoctorHours();
  const doctors = [
    ...new Map(
      [...accounts, ...hours.map((h) => h.optometrist)].map((d) => [d.id, d] as const),
    ).values(),
  ];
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
