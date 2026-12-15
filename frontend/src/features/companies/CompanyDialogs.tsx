import { useState } from 'react';
import { errorMessage } from '@/api/client';
import { outlineButton, primaryButton } from '@/components/buttons';
import { FormError, FormField, FormSelect } from '@/components/FormField';
import { ConfirmDialog, Modal, ModalFooter } from '@/components/Modal';
import { useCompanyNameForm } from '@/features/companies/forms';
import { useCompanies, useMergeCompany, useRemoveCompany } from '@/features/companies/useCompanies';
import { plural } from '@/lib/format';
import type { Company } from '@/types/clinic';

// The admin's company windows: add or rename one, merge a duplicate into another, remove one.
// Mount one only while it is open.

export function CompanyNameDialog({
  editing,
  onClose,
}: {
  editing?: Company;
  onClose: () => void;
}) {
  const {
    register,
    onSubmit,
    formError,
    formState: { errors, isSubmitting },
  } = useCompanyNameForm(editing, onClose);
  return (
    <Modal
      title={editing ? 'Rename company' : 'New company'}
      description={
        editing ? `Its ${plural(editing.patientCount, 'patient')} follow the new name.` : undefined
      }
      onClose={onClose}
    >
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <FormError message={formError} />
        <FormField
          label="Company name"
          autoFocus
          error={errors.name?.message}
          {...register('name')}
        />
        <ModalFooter>
          <button type="button" onClick={onClose} className={outlineButton}>
            Cancel
          </button>
          <button type="submit" disabled={isSubmitting} className={primaryButton}>
            {isSubmitting ? 'Saving…' : editing ? 'Save' : 'Add company'}
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

// For a company entered twice: its patients and field visits move to the one kept.
export function MergeCompanyDialog({
  company,
  onClose,
}: {
  company: Company;
  onClose: () => void;
}) {
  const others = useCompanies('').companies.filter((c) => c.id !== company.id);
  const [intoId, setIntoId] = useState('');
  const into = others.find((c) => c.id === intoId);
  const merge = useMergeCompany(company, onClose);
  return (
    <ConfirmDialog
      title={`Merge ${company.name}?`}
      description={`Its ${plural(company.patientCount, 'patient')} and field visits move to the company you keep, and ${company.name} is removed.`}
      confirmLabel={merge.isPending ? 'Merging…' : 'Merge'}
      disabled={!into || merge.isPending}
      onConfirm={() => into && merge.mutate(into)}
      onClose={onClose}
    >
      <FormSelect
        label="Keep"
        name="intoId"
        value={intoId}
        onChange={(e) => setIntoId(e.target.value)}
      >
        <option value="">Choose the company to keep</option>
        {others.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </FormSelect>
      {merge.error && <FormError message={errorMessage(merge.error)} />}
    </ConfirmDialog>
  );
}

// The server refuses one with patients or field visits (company_in_use) and says to merge it.
export function RemoveCompanyDialog({
  company,
  onClose,
}: {
  company: Company;
  onClose: () => void;
}) {
  const remove = useRemoveCompany(company, onClose);
  return (
    <ConfirmDialog
      title={`Remove ${company.name}?`}
      description="It leaves the company list. Only a company with no patients or field visits can be removed."
      confirmLabel={remove.isPending ? 'Removing…' : 'Remove'}
      disabled={remove.isPending}
      onConfirm={() => remove.mutate()}
      onClose={onClose}
    >
      {remove.error && <FormError message={errorMessage(remove.error)} />}
    </ConfirmDialog>
  );
}
