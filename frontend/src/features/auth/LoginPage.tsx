import { useLoginForm, type LoginForm } from '@/features/auth/forms';
import { Navigate, Link, useLocation } from 'react-router';
import { signedOutIdle } from '@/features/auth/useIdleLogout';
import { landingFor, useAuth, useFromState } from '@/features/auth/authContext';
import { useIsDesktop } from '@/lib/useMediaQuery';
import { useState } from 'react';
import { LoaderCircle, Lock, Mail } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BrandPanel, AuthMobileShell } from '@/features/auth/AuthLayout';
import {
  IconField,
  ShowToggle,
  MobileField,
  MobileShowToggle,
  MobileSubmitButton,
} from '@/features/auth/AuthFields';

// Phones see the navy-header card; 1024px and wider see the two-panel web layout.
export function LoginPage() {
  const { user, isLoading } = useAuth();
  const from = useFromState();
  const form = useLoginForm();
  const isDesktop = useIsDesktop();
  if (isLoading) return null; // no flash of the form while the session is restored
  if (user) return <Navigate to={landingFor(user.role, from)} replace />;
  return isDesktop ? <LoginDesktop form={form} /> : <LoginMobile form={form} />;
}

// Web view (1024px and wider): same brand panel as register, sign-in card on the right.
function LoginDesktop({ form }: { form: LoginForm }) {
  // "Create an account" keeps the page that sent the visitor here, so they return to it after.
  const { state } = useLocation();
  const {
    register,
    formState: { errors, isSubmitting },
    formError,
    onSubmit,
  } = form;
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="flex min-h-screen font-sans">
      <BrandPanel description="Sign in to view your records, book visits, and stay connected with MRB Optical Clinic." />
      <main className="flex flex-1 flex-col justify-center bg-page px-10 py-8">
        <div className="mx-auto w-full max-w-[480px] rounded-2xl border border-line bg-surface p-8 shadow-auth-card">
          <header className="mb-6">
            <h1 className="text-[28px] leading-[1.2] font-bold text-balance text-ink">
              Welcome back
            </h1>
            <p className="mt-1 text-sm text-subtle">Sign in to your OCULA account.</p>
          </header>
          <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
            {signedOutIdle(state) && !formError && (
              <p
                role="status"
                className="rounded-xl border border-line bg-page p-3.5 text-[13px] text-ink"
              >
                You were signed out after 30 minutes without activity.
              </p>
            )}
            {formError && (
              <div
                role="alert"
                className="rounded-xl border border-danger-line bg-danger-soft p-3.5 text-[13px] text-danger-ink"
              >
                {formError}
              </div>
            )}
            <IconField
              label="Email or Mobile Number"
              icon={Mail}
              type="text"
              autoComplete="username"
              placeholder="Enter your email or mobile number"
              error={errors.identifier?.message}
              {...register('identifier')}
            />
            <IconField
              label="Password"
              icon={Lock}
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Enter your password"
              error={errors.password?.message}
              trailing={
                <ShowToggle
                  shown={showPassword}
                  label="password"
                  onToggle={() => setShowPassword((v) => !v)}
                />
              }
              {...register('password')}
            />
            <div className="-mt-3 text-right">
              <Link
                to="/forgot-password"
                className="-my-1.5 inline-block rounded-md px-1 py-1.5 text-[13px] font-semibold text-brand-link hover:underline focus-visible:ring-2 focus-visible:ring-brand-link focus-visible:outline-none"
              >
                Forgot your password?
              </Link>
            </div>
            <Button
              type="submit"
              disabled={isSubmitting}
              className="mt-3 h-12 w-full rounded-xl bg-action text-base font-semibold text-white shadow-[0_2px_8px_-2px_color-mix(in_oklab,var(--color-action)_35%,transparent)] hover:bg-action-hover"
            >
              {isSubmitting && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
              {isSubmitting ? 'Signing in…' : 'Sign In'}
            </Button>
          </form>
          <p className="mt-3 text-center text-sm text-subtle">
            New patient?{' '}
            <Link
              to="/register"
              state={state}
              className="inline-block rounded-md px-1 py-1.5 font-semibold text-brand-link hover:underline focus-visible:ring-2 focus-visible:ring-brand-link focus-visible:outline-none"
            >
              Create an account
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}

// Phone-width view: same navy header and white sheet as the mobile register page.
function LoginMobile({ form }: { form: LoginForm }) {
  const { state } = useLocation();
  const {
    register,
    formState: { errors, isSubmitting },
    formError,
    onSubmit,
  } = form;
  const [showPw, setShowPw] = useState(false);

  return (
    <AuthMobileShell
      lead="Sign in to see your records & book visits."
      title="Welcome back"
      subtitle="Sign in to your OCULA account."
    >
      {signedOutIdle(state) && !formError && (
        <p
          role="status"
          className="rounded-xl border border-line bg-page px-4 py-3 text-sm text-ink"
        >
          You were signed out after 30 minutes without activity.
        </p>
      )}
      {formError && (
        <div
          role="alert"
          className="rounded-xl border border-danger-line bg-danger-soft px-4 py-3 text-sm font-medium text-danger-ink"
        >
          {formError}
        </div>
      )}

      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
        <MobileField
          label="Email or Mobile Number"
          icon={Mail}
          type="text"
          autoComplete="username"
          placeholder="Enter your email or mobile number"
          error={errors.identifier?.message}
          {...register('identifier')}
        />
        <MobileField
          label="Password"
          icon={Lock}
          type={showPw ? 'text' : 'password'}
          autoComplete="current-password"
          placeholder="Enter your password"
          error={errors.password?.message}
          trailing={
            <MobileShowToggle
              shown={showPw}
              noun="password"
              onToggle={() => setShowPw((s) => !s)}
            />
          }
          {...register('password')}
        />
        <Link
          to="/forgot-password"
          className="-mt-3 inline-flex min-h-11 items-center self-end rounded-lg px-1 text-sm font-semibold text-brand-link hover:underline focus-visible:ring-2 focus-visible:ring-brand-link focus-visible:outline-none"
        >
          Forgot your password?
        </Link>
        <MobileSubmitButton pending={isSubmitting} label="Sign In" pendingLabel="Signing in…" />
      </form>

      <p className="text-center text-[15px] text-subtle">
        New patient?{' '}
        <Link
          to="/register"
          state={state}
          className="inline-flex min-h-11 items-center rounded-lg px-1 font-semibold text-brand-link hover:underline focus-visible:ring-2 focus-visible:ring-brand-link focus-visible:outline-none"
        >
          Create an account
        </Link>
      </p>
    </AuthMobileShell>
  );
}
