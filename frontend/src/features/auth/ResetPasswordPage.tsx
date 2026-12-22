import { Check, Lock } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { textLink } from '@/components/buttons';
import { AuthField, MobileSubmitButton } from '@/features/auth/AuthFields';
import { AuthFooter, AuthFrame, AuthMessages } from '@/features/auth/AuthLayout';
import { useResetPasswordForm } from '@/features/auth/forms';
import { resetFrom } from '@/features/auth/savedLogin';
import { useIsDesktop } from '@/lib/useMediaQuery';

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
          <AuthField
            phone={!desktop}
            label="New password"
            icon={Lock}
            type="password"
            autoComplete="new-password"
            placeholder="At least 8 characters"
            error={errors.newPassword?.message}
            {...register('newPassword')}
          />
          <AuthField
            phone={!desktop}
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
      <AuthFooter desktop={desktop}>
        <Link to={done ? resetFrom() : '/forgot-password'} className={textLink}>
          {done ? 'Go to sign in' : 'Request a new reset link'}
        </Link>
      </AuthFooter>
    </AuthFrame>
  );
}
