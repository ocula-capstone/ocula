import { errorMessage } from '@/api/client';
import { ROLE_LABEL } from '@/app/nav';
import { outlineButton, primaryButton } from '@/components/buttons';
import { FormCheck, FormError, FormField, FormSelect } from '@/components/FormField';
import { ConfirmDialog, Modal, ModalFooter } from '@/components/Modal';
import { TemporaryPassword } from '@/components/CopyButton';
import { useBranches } from '@/features/branches/branchContext';
import { useResetUserPassword } from '@/features/users/useUsers';
import type { StaffAccount } from '@/types/auth';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { createUser, updateUser } from '@/api/users';
import { ACCOUNT_TAKEN, handleSubmitError } from '@/lib/formErrors';
import { formatPhone, normalizePhone } from '@/lib/format';
import { showUndo } from '@/lib/undoToast';
import { useRefresh } from '@/lib/useRefresh';

// The admin's account windows: a new staff member or optometrist (then their one-time password),
// edit one (the admin account: name, email and phone only), and reset one's password. Mount one
// only while it is open.

export function UserDialog({ editing, onClose }: { editing?: StaffAccount; onClose: () => void }) {
  const {
    register,
    watch,
    setValue,
    onSubmit,
    formError,
    created,
    isAdmin,
    formState: { errors, isSubmitting },
  } = useUserForm(editing, onClose);
  const branches = useBranches().data ?? [];
  const picked = watch('branchIds');
  if (created)
    return (
      <Modal title="Account created" onClose={onClose}>
        <TemporaryPassword
          name={watch('fullName')}
          password={created.password}
          mustChange={created.mustChange}
          onClose={onClose}
        />
      </Modal>
    );
  return (
    <Modal
      title={editing ? 'Edit user' : 'New user'}
      description={
        editing ? (editing.email ?? undefined) : 'They sign in with their email or mobile number.'
      }
      onClose={onClose}
    >
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <FormError message={formError} />
        <FormField label="Full name" error={errors.fullName?.message} {...register('fullName')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label="Email"
            type="email"
            error={errors.email?.message}
            {...register('email')}
          />
          <FormField
            label="Mobile number"
            type="tel"
            inputMode="tel"
            error={errors.phone?.message}
            {...register('phone')}
          />
        </div>
        {!isAdmin && (
          <>
            <FormSelect label="Role" error={errors.role?.message} {...register('role')}>
              <option value="staff">{ROLE_LABEL.staff}</option>
              <option value="optometrist">{ROLE_LABEL.optometrist}</option>
            </FormSelect>
            <fieldset className="space-y-2">
              <legend className="mb-2 text-sm text-subtle">Works at</legend>
              {branches.map((b) => (
                <FormCheck
                  key={b.id}
                  label={b.name}
                  checked={picked.includes(b.id)}
                  onChange={(on) =>
                    setValue(
                      'branchIds',
                      on ? [...picked, b.id] : picked.filter((id) => id !== b.id),
                      {
                        shouldValidate: true,
                      },
                    )
                  }
                />
              ))}
              {errors.branchIds && (
                <p role="alert" className="text-sm text-danger-ink">
                  {errors.branchIds.message}
                </p>
              )}
            </fieldset>
          </>
        )}
        <ModalFooter>
          <button type="button" onClick={onClose} className={outlineButton}>
            Cancel
          </button>
          <button type="submit" disabled={isSubmitting} className={primaryButton}>
            {isSubmitting ? 'Saving…' : editing ? 'Save' : 'Create account'}
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

// Asks first: the new password signs them out everywhere.
export function ResetUserPasswordDialog({
  user,
  onClose,
}: {
  user: StaffAccount;
  onClose: () => void;
}) {
  const reset = useResetUserPassword(user.id);
  if (reset.data)
    return (
      <Modal title="Password reset" onClose={onClose}>
        <TemporaryPassword name={user.fullName} password={reset.data} onClose={onClose} />
      </Modal>
    );
  return (
    <ConfirmDialog
      title="Reset password?"
      description={`${user.fullName} is signed out and gets a one-time password to sign in with.`}
      confirmLabel={reset.isPending ? 'Resetting…' : 'Reset password'}
      disabled={reset.isPending}
      onConfirm={() => reset.mutate()}
      onClose={onClose}
    >
      {reset.error && <FormError message={errorMessage(reset.error)} />}
    </ConfirmDialog>
  );
}

// The New user and Edit user form: its checks, with the server's limits and wording, and its
// submit. The dialogs above only lay it out.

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
function useUserForm(editing: StaffAccount | undefined, onSaved: () => void) {
  const refresh = useRefresh('user');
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
      void refresh();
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
