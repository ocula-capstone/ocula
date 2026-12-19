import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { createUser, updateUser } from '@/api/users';
import { ACCOUNT_TAKEN, handleSubmitError } from '@/lib/formErrors';
import { formatPhone, normalizePhone } from '@/lib/phone';
import { showUndo } from '@/lib/undoToast';
import type { StaffAccount } from '@/types/auth';

// The New user and Edit user form: its checks, with the server's limits and wording, and its
// submit. The dialog in UserDialogs only lays it out.

const userSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(1, 'Enter the full name.')
    .max(120, 'Use 120 characters or fewer'),
  email: z
    .string()
    .trim()
    .refine((v) => z.email().safeParse(v).success, 'Enter a valid email address.')
    .transform((v) => v.toLowerCase()),
  phone: z
    .string()
    .refine((v) => normalizePhone(v) !== null, 'Enter a valid mobile number, e.g. 0917 123 4567')
    .transform((v) => normalizePhone(v) ?? ''),
  role: z.enum(['staff', 'optometrist'], 'Choose staff or optometrist.'),
  branchIds: z
    .array(z.string(), 'Choose at least one branch.')
    .min(1, 'Choose at least one branch.'),
});
// The admin account keeps its role and has no branches: only name, email and phone change.
const adminSchema = userSchema.extend({ branchIds: z.array(z.string()) });
type UserFormInput = z.input<typeof userSchema>;
type UserValues = z.output<typeof userSchema>;
const FIELDS = Object.keys(userSchema.shape) as (keyof UserFormInput)[];

// Saves a new account (then `created` holds its one-time password and whether it must be changed)
// or the changes to one (then `onSaved`). Either refreshes the list.
export function useUserForm(editing: StaffAccount | undefined, onSaved: () => void) {
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState('');
  const [created, setCreated] = useState<{ password: string; mustChange: boolean } | null>(null);
  const isAdmin = editing?.role === 'admin';
  const form = useForm<UserFormInput, unknown, UserValues>({
    resolver: zodResolver(isAdmin ? adminSchema : userSchema),
    mode: 'onTouched',
    defaultValues: {
      fullName: editing?.fullName ?? '',
      email: editing?.email ?? '',
      phone: editing?.phone ? formatPhone(editing.phone) : '',
      role: editing?.role === 'optometrist' ? 'optometrist' : 'staff',
      branchIds: editing?.branches.map((b) => b.id) ?? [],
    },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError('');
    try {
      if (isAdmin) {
        const { fullName, email, phone } = values;
        await updateUser(editing.id, { fullName, email, phone });
      } else if (editing) await updateUser(editing.id, values);
      else setCreated(await createUser(values));
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      if (editing) {
        showUndo(`${values.fullName} saved`);
        onSaved();
      }
    } catch (err) {
      handleSubmitError(err, {
        setError: form.setError,
        setFormError,
        fields: FIELDS,
        byCode: ACCOUNT_TAKEN,
      });
    }
  });

  return { ...form, formError, onSubmit, created, isAdmin };
}
