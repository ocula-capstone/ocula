import { useState } from 'react';
import { Link } from 'react-router';
import { errorMessage } from '@/api/client';
import { outlineButton, primaryButton, textLink } from '@/components/buttons';
import { ErrorState } from '@/components/Panel';
import { formatPhone, plural } from '@/lib/format';
import { FormError, FormField, FormSelect } from '@/components/FormField';
import { ConfirmDialog, Modal, ModalFooter } from '@/components/Modal';
import {
  useCompanies,
  useCompanyPatients,
  useMergeCompany,
  useRemoveCompany,
} from '@/features/companies/useCompanies';
import type { Company } from '@/types/clinic';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { createCompany, renameCompany } from '@/api/companies';
import { handleSubmitError } from '@/lib/formErrors';
import { showUndo } from '@/lib/undoToast';
import { useRefresh } from '@/lib/useRefresh';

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

// The company's patients: the same records as on Patients, each opening its file.
export function CompanyPatientsDialog({
  company,
  onClose,
}: {
  company: Company;
  onClose: () => void;
}) {
  const { data, isPending, error, refetch } = useCompanyPatients(company.id);
  return (
    <Modal
      title={company.name}
      description={isPending ? 'Loading…' : plural(data?.total ?? 0, 'patient')}
      onClose={onClose}
    >
      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : data?.items.length === 0 ? (
        <p className="py-6 text-center text-sm text-subtle">No patients yet.</p>
      ) : (
        <ul className="max-h-[60vh] divide-y divide-line overflow-y-auto">
          {data?.items.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 py-1">
              <Link to={`/admin/patients/${p.id}`} className={textLink}>
                {p.name}
              </Link>
              <span className="text-[13px] text-subtle">
                {[p.code, p.phone && formatPhone(p.phone)].filter(Boolean).join(' · ')}
              </span>
            </li>
          ))}
        </ul>
      )}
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

// The New company and Rename form, with the server's limits and wording.
const nameSchema = z.object({
  name: z.string().trim().min(1, 'Enter the company name.').max(120, 'Use 120 characters or fewer'),
});

// Adds a company, or renames `editing` (its patients follow the new name). Both reload the list.
function useCompanyNameForm(editing: Company | undefined, onSaved: () => void) {
  const refresh = useRefresh('company');
  const [formError, setFormError] = useState('');
  const form = useForm({
    resolver: zodResolver(nameSchema),
    defaultValues: { name: editing?.name ?? '' },
  });

  const onSubmit = form.handleSubmit(async ({ name }) => {
    setFormError('');
    try {
      const saved = editing ? await renameCompany(editing.id, name) : await createCompany(name);
      void refresh();
      showUndo(editing ? `Renamed to ${saved.name}` : `${saved.name} added`);
      onSaved();
    } catch (err) {
      // "Acme Corp is already on the list.": the server names the one to use instead.
      handleSubmitError(err, {
        setError: form.setError,
        setFormError,
        fields: ['name'],
        byCode: { company_exists: ['name'] },
      });
    }
  });

  return { ...form, formError, onSubmit };
}
