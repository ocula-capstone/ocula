import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { ApiError } from '@/api/client';
import { createCompany, renameCompany } from '@/api/companies';
import { handleSubmitError } from '@/lib/formErrors';
import { showUndo } from '@/lib/undoToast';
import { useRefresh } from '@/lib/useRefresh';
import type { Company } from '@/types/clinic';

// The New company and Rename form, with the server's limits and wording.
const nameSchema = z.object({
  name: z.string().trim().min(1, 'Enter the company name.').max(120, 'Use 120 characters or fewer'),
});

// Adds a company, or renames `editing` (its patients follow the new name). Both reload the list.
export function useCompanyNameForm(editing: Company | undefined, onSaved: () => void) {
  const refresh = useRefresh('companies', 'patients');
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
      if (err instanceof ApiError && err.code === 'company_exists')
        form.setError('name', { message: err.message }, { shouldFocus: true });
      else handleSubmitError(err, { setError: form.setError, setFormError, fields: ['name'] });
    }
  });

  return { ...form, formError, onSubmit };
}
