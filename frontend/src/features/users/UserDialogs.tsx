import { errorMessage } from '@/api/client';
import { ROLE_LABEL } from '@/app/nav';
import { outlineButton, primaryButton } from '@/components/buttons';
import { FormCheck, FormError, FormField, FormSelect } from '@/components/FormField';
import { ConfirmDialog, Modal, ModalFooter } from '@/components/Modal';
import { TemporaryPassword } from '@/components/TemporaryPassword';
import { useBranches } from '@/features/branches/branchContext';
import { useUserForm } from '@/features/users/forms';
import { useResetUserPassword } from '@/features/users/useUsers';
import type { StaffAccount } from '@/types/auth';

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
                <p role="alert" className="text-sm text-destructive">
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
