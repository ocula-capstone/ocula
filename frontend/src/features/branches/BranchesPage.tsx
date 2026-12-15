import { useState } from 'react';
import { outlineButton, primaryButton, rowAction } from '@/components/buttons';
import { ErrorState } from '@/components/EmptyState';
import { FormCheck, FormError, FormField, FormTextArea } from '@/components/FormField';
import { Modal, ModalFooter } from '@/components/Modal';
import { PageHeader } from '@/components/PageHeader';
import { Panel, PanelEmpty } from '@/components/Panel';
import { from24 } from '@/features/appointments/days';
import { useBranches } from '@/features/branches/branchContext';
import { useBranchForm } from '@/features/branches/forms';
import type { Branch } from '@/types/branch';

// The admin's branches: each one's address and phone, whether patients may book it in the app, and
// when it closes (visits not checked in by then become no-shows). Edit changes them.
export function BranchesPage() {
  const { data: branches = [], isPending, error, refetch } = useBranches();
  const [editing, setEditing] = useState<Branch | null>(null);
  return (
    <>
      <PageHeader
        title="Branches"
        description="Each branch's details, online booking and closing time."
      />
      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : (
        <Panel title="Branches" count={branches.length}>
          {isPending && <PanelEmpty>Loading the branches…</PanelEmpty>}
          {!isPending && branches.length === 0 && <PanelEmpty>No branches yet.</PanelEmpty>}
          <ul className="divide-y divide-line">
            {branches.map((b) => (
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
            ))}
          </ul>
        </Panel>
      )}
      {editing && <BranchDialog branch={editing} onClose={() => setEditing(null)} />}
    </>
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
