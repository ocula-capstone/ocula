import { Mail } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { textLink } from '@/components/buttons';
import { LOGIN_PATH } from '@/features/auth/authContext';
import { IconField, MobileField, MobileSubmitButton } from '@/features/auth/AuthFields';
import { AuthFrame, AuthMessages } from '@/features/auth/AuthLayout';
import { useForgotPasswordForm } from '@/features/auth/forms';
import { useIsDesktop } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';

// Asks for a reset link by email. "Back to sign in" returns to the page that sent them here (patient
// or clinic sign-in), and the emailed link remembers it.
export function ForgotPasswordPage() {
  const signIn = (useLocation().state as { signIn?: string } | null)?.signIn ?? LOGIN_PATH.patient;
  const desktop = useIsDesktop();
  const {
    register,
    onSubmit,
    formError,
    sentMessage,
    formState: { errors, isSubmitting },
  } = useForgotPasswordForm(signIn);
  const Field = desktop ? IconField : MobileField;

  return (
    <AuthFrame
      desktop={desktop}
      forPatients={signIn === LOGIN_PATH.patient}
      brand="Reset your password with a link sent to your email."
      lead="We'll email you a link to reset it."
      title="Forgot password"
      subtitle="Enter your email and we'll send you a reset link."
    >
      {sentMessage ? (
        <AuthMessages error="" notice={sentMessage} />
      ) : (
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
          <AuthMessages error={formError} />
          <Field
            label="Email"
            icon={Mail}
            type="email"
            autoComplete="email"
            placeholder="Enter your email address"
            error={errors.email?.message}
            {...register('email')}
          />
          <MobileSubmitButton
            pending={isSubmitting}
            label="Send reset link"
            pendingLabel="Sending…"
          />
        </form>
      )}
      {/* The phone shell spaces its own parts; the desktop card needs the gap. */}
      <p className={cn('text-center text-sm', desktop && 'mt-3')}>
        <Link to={signIn} className={cn(textLink, 'px-1')}>
          Back to sign in
        </Link>
      </p>
    </AuthFrame>
  );
}
