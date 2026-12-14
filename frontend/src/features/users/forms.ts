import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { createUser, updateUser } from '@/api/users';
import { handleSubmitError } from '@/lib/formErrors';
import { formatPhone, normalizePhone } from '@/lib/phone';
import { showUndo } from '@/lib/undoToast';
import type { StaffAccount } from '@/types/auth';

// The New user and Edit user form: its checks, with the server's limits and wording, and its
// submit. The dialog in UserDialogs only lays it out.

export const userSchema = z.object({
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
type UserInput = z.input<typeof userSchema>;
type UserValues = z.output<typeof userSchema>;
const FIELDS = Object.keys(userSchema.shape) as (keyof UserInput)[];

const TAKEN = {
  phone_taken: ['phone', 'Another account already uses this mobile number'],
  email_taken: ['email', 'Another account already uses this email'],
} as const;

// Saves a new account (POST /users: `password` then holds its one-time password, shown once) or
// the changes to one (PATCH /users/:id, then `onSaved`). Either refreshes the list.
export function useUserForm(editing: StaffAccount | undefined, onSaved: () => void) {
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState('');
  const [password, setPassword] = useState<string | null>(null);
  const form = useForm<UserInput, unknown, UserValues>({
    resolver: zodResolver(userSchema),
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
      if (editing) await updateUser(editing.id, values);
      else setPassword(await createUser(values));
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
        byCode: TAKEN,
      });
    }
  });

  return { ...form, formError, onSubmit, password };
}
