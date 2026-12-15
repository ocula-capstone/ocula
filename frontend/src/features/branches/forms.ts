import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { updateBranch } from '@/api/branches';
import { handleSubmitError } from '@/lib/formErrors';
import { showUndo } from '@/lib/undoToast';
import type { Branch } from '@/types/branch';

// The Edit branch form: its checks, with the server's limits and wording, and its submit. The
// window in BranchesPage only lays it out.

// An empty box clears the field (null); anything typed is trimmed and kept to the server's limit.
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use ${max} characters or fewer`)
    .transform((v) => v || null);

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
export function useBranchForm(branch: Branch, onSaved: () => void) {
  const queryClient = useQueryClient();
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
      await queryClient.invalidateQueries({ queryKey: ['branches'] });
      showUndo(`${values.name} saved`);
      onSaved();
    } catch (err) {
      handleSubmitError(err, { setError: form.setError, setFormError, fields: FIELDS });
    }
  });

  return { ...form, formError, onSubmit };
}
