import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { FormError, FormField } from '@/components/FormField';
import { AuthCard } from '@/features/auth/AuthCard';
import { useForgotPasswordForm } from '@/features/auth/forms';

export function ForgotPasswordPage() {
  const {
    register,
    onSubmit,
    formError,
    sentMessage,
    formState: { errors, isSubmitting },
  } = useForgotPasswordForm();

  return (
    <AuthCard
      title="Forgot password"
      description="Enter your email and we'll send you a reset link."
      footer={
        <Link to="/login" className="underline">
          Back to sign in
        </Link>
      }
    >
      {sentMessage ? (
        <p role="status">{sentMessage}</p>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <FormError message={formError} />
          <FormField
            label="Email"
            type="email"
            autoComplete="email"
            error={errors.email?.message}
            {...register('email')}
          />
          <Button type="submit" disabled={isSubmitting} className="w-full">
            {isSubmitting ? 'Sending…' : 'Send reset link'}
          </Button>
        </form>
      )}
    </AuthCard>
  );
}
