import { Check, Lock } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { textLink } from '@/components/buttons';
import { IconField, MobileField, MobileSubmitButton } from '@/features/auth/AuthFields';
import { AuthFrame, AuthMessages } from '@/features/auth/AuthLayout';
import { useResetPasswordForm } from '@/features/auth/forms';
import { resetFrom } from '@/features/auth/savedLogin';
import { useIsDesktop } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';

// The emailed reset link: a new password, then "Go to sign in" (the page the link was asked from).
export function ResetPasswordPage() {
  const token = useSearchParams()[0].get('token');
  const desktop = useIsDesktop();
  const {
    register,
    onSubmit,
    formError,
    done,
    formState: { errors, isSubmitting },
  } = useResetPasswordForm(token ?? '');
  const Field = desktop ? IconField : MobileField;

  return (
    <AuthFrame
      desktop={desktop}
      forPatients={false}
      brand="Choose a new password for your OCULA account."
      lead="Choose a new password."
      title="Reset password"
      subtitle="Choose a new password."
    >
      {!token ? (
        <AuthMessages error="This reset link is missing its token." />
      ) : done ? (
        <AuthMessages error="" notice="Your password has been reset. You can now sign in." />
      ) : (
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
          <AuthMessages error={formError} />
          <Field
            label="New password"
            icon={Lock}
            type="password"
            autoComplete="new-password"
            placeholder="At least 8 characters"
            error={errors.newPassword?.message}
            {...register('newPassword')}
          />
          <Field
            label="Confirm new password"
            icon={Check}
            type="password"
            autoComplete="new-password"
            placeholder="Re-enter the new password"
            error={errors.confirmPassword?.message}
            {...register('confirmPassword')}
          />
          <MobileSubmitButton
            pending={isSubmitting}
            label="Reset password"
            pendingLabel="Saving…"
          />
        </form>
      )}
      {/* The phone shell spaces its own parts; the desktop card needs the gap. */}
      <p className={cn('text-center text-sm', desktop && 'mt-3')}>
        <Link to={done ? resetFrom() : '/forgot-password'} className={cn(textLink, 'px-1')}>
          {done ? 'Go to sign in' : 'Request a new reset link'}
        </Link>
      </p>
    </AuthFrame>
  );
}
