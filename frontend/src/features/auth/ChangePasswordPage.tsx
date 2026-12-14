import { primaryButton } from '@/components/buttons';
import { FormError, FormField } from '@/components/FormField';
import { PageHeader } from '@/components/PageHeader';
import { useChangePasswordForm } from '@/features/auth/forms';

// Rendered inside the signed-in frame at /me, /staff, /doctor and /admin change-password (the frame
// already holds the page's <main>). A user with a temporary password is held here until they change
// it.
export function ChangePasswordPage() {
  const {
    register,
    onSubmit,
    formError,
    done,
    formState: { errors, isSubmitting },
  } = useChangePasswordForm();

  return (
    <>
      <PageHeader title="Change your password" />
      <form
        onSubmit={onSubmit}
        noValidate
        className="max-w-md space-y-4 rounded-2xl border border-line bg-surface p-5 lg:p-6"
      >
        <FormError message={formError} />
        {done && <p role="status">Your password has been changed.</p>}
        <FormField
          label="Current password"
          type="password"
          autoComplete="current-password"
          error={errors.currentPassword?.message}
          {...register('currentPassword')}
        />
        <FormField
          label="New password"
          type="password"
          autoComplete="new-password"
          error={errors.newPassword?.message}
          {...register('newPassword')}
        />
        <FormField
          label="Confirm new password"
          type="password"
          autoComplete="new-password"
          error={errors.confirmPassword?.message}
          {...register('confirmPassword')}
        />
        <button type="submit" disabled={isSubmitting} className={`${primaryButton} w-full`}>
          {isSubmitting ? 'Saving…' : 'Change password'}
        </button>
      </form>
    </>
  );
}
