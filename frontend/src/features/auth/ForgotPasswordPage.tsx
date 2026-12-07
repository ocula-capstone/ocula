import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { forgotPassword } from '@/api/auth';
import { Button } from '@/components/ui/button';
import { FormError, FormField } from '@/components/FormField';
import { AuthCard } from '@/features/auth/AuthCard';
import { handleSubmitError } from '@/lib/formErrors';
import { forgotPasswordSchema, type ForgotPasswordValues } from '@/features/auth/forms';

export function ForgotPasswordPage() {
  const [formError, setFormError] = useState('');
  const [sentMessage, setSentMessage] = useState('');
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordValues>({ resolver: zodResolver(forgotPasswordSchema) });

  const onSubmit = handleSubmit(async ({ email }) => {
    setFormError('');
    try {
      setSentMessage((await forgotPassword(email)).message);
    } catch (err) {
      handleSubmitError(err, { setError, setFormError, fields: ['email'] });
    }
  });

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
