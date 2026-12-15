import { useLoginCodeForm, useLoginForm, type LoginForm } from '@/features/auth/forms';
import { Navigate, Link, useLocation } from 'react-router';
import { signedOutIdle } from '@/features/auth/useIdleLogout';
import { landingFor, useAuth, useFromState } from '@/features/auth/authContext';
import { cn } from '@/lib/utils';
import type { LoginPortal } from '@/types/auth';
import { useIsDesktop } from '@/lib/useMediaQuery';
import { useState } from 'react';
import { KeyRound, LoaderCircle, Lock, Mail } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BrandPanel, AuthMobileShell } from '@/features/auth/AuthLayout';
import {
  IconField,
  ShowToggle,
  MobileField,
  MobileShowToggle,
  MobileSubmitButton,
} from '@/features/auth/AuthFields';

// Each sign-in page's words. Patients use /login; staff, optometrists and admin use /clinic/login.
const TEXT = {
  patient: {
    title: 'Welcome back',
    subtitle: 'Sign in to your OCULA account.',
    brand: 'Sign in to view your records, book visits, and stay connected with MRB Optical Clinic.',
    lead: 'Sign in to see your records & book visits.',
  },
  clinic: {
    title: 'Clinic sign-in',
    subtitle: 'For clinic staff, optometrists and the admin.',
    brand: 'Sign in to run the clinic: appointments, exams, billing and reports.',
    lead: 'Sign in to run the clinic.',
  },
};

// Phones see the navy-header card; 1024px and wider see the two-panel web layout.
export function LoginPage({ portal }: { portal: LoginPortal }) {
  const { user, isLoading } = useAuth();
  const from = useFromState();
  const form = useLoginForm(portal);
  const isDesktop = useIsDesktop();
  if (isLoading) return null; // no flash of the form while the session is restored
  if (user) return <Navigate to={landingFor(user.role, from)} replace />;
  if (form.codeStep) return <LoginCodeStep login={form} desktop={isDesktop} />;
  return isDesktop ? <LoginDesktop form={form} /> : <LoginMobile form={form} />;
}

// Clinic accounts, after the password: the code emailed to them, in the same frame as the login.
function LoginCodeStep({ login, desktop }: { login: LoginForm; desktop: boolean }) {
  const {
    register,
    formState: { errors, isSubmitting },
    step,
    formError,
    notice,
    onSubmit,
    resend,
    resending,
    wait,
  } = useLoginCodeForm(login);
  const Field = desktop ? IconField : MobileField;
  const title = 'Check your email';
  const subtitle = `We sent a 6-digit code to ${step.sentTo}. It works for ${Math.round(step.expiresIn / 60)} minutes.`;
  const linkClass =
    'inline-flex min-h-11 items-center rounded-lg px-1 text-sm font-semibold text-brand-link hover:underline focus-visible:ring-2 focus-visible:ring-brand-link focus-visible:outline-none disabled:cursor-not-allowed disabled:text-subtle disabled:no-underline';

  const body = (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
      {notice && !formError && (
        <p role="status" className="rounded-xl border border-line bg-page p-3.5 text-sm text-ink">
          {notice}
        </p>
      )}
      {formError && (
        <div
          role="alert"
          className="rounded-xl border border-danger-line bg-danger-soft p-3.5 text-sm text-danger-ink"
        >
          {formError}
        </div>
      )}
      <Field
        label="Sign-in code"
        icon={KeyRound}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={7}
        autoFocus
        placeholder="6-digit code"
        error={errors.code?.message}
        {...register('code')}
      />
      <label className="flex min-h-11 items-center gap-3 text-sm text-ink">
        <input
          type="checkbox"
          className="size-5 shrink-0 accent-brand"
          {...register('rememberDevice')}
        />
        Don’t ask for a code on this device for 30 days (not for admin accounts)
      </label>
      <MobileSubmitButton pending={isSubmitting} label="Verify" pendingLabel="Verifying…" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={resend}
          disabled={wait > 0 || resending}
          className={linkClass}
        >
          {wait > 0 ? `Resend code in ${wait} s` : resending ? 'Sending…' : 'Resend code'}
        </button>
        <button type="button" onClick={() => login.backToPassword()} className={linkClass}>
          Use another account
        </button>
      </div>
    </form>
  );

  if (!desktop)
    return (
      <AuthMobileShell lead="One more step to sign in." title={title} subtitle={subtitle}>
        {body}
      </AuthMobileShell>
    );
  return (
    <div className="flex min-h-screen font-sans">
      <BrandPanel description="Clinic accounts confirm each sign-in with a code sent by email." />
      <main className="flex flex-1 flex-col justify-center bg-page px-10 py-8">
        <div className="mx-auto w-full max-w-[480px] rounded-2xl border border-line bg-surface p-8 shadow-auth-card">
          <header className="mb-6">
            <h1 className="text-[28px] leading-[1.2] font-bold text-balance text-ink">{title}</h1>
            <p className="mt-1 text-sm text-subtle">{subtitle}</p>
          </header>
          {body}
        </div>
      </main>
    </div>
  );
}

// Web view (1024px and wider): same brand panel as register, sign-in card on the right.
function LoginDesktop({ form }: { form: LoginForm }) {
  const { state } = useLocation();
  const {
    register,
    formState: { errors, isSubmitting },
    formError,
    onSubmit,
  } = form;
  const [showPassword, setShowPassword] = useState(false);
  const text = TEXT[form.portal];

  return (
    <div className="flex min-h-screen font-sans">
      <BrandPanel description={text.brand} />
      <main className="flex flex-1 flex-col justify-center bg-page px-10 py-8">
        <div className="mx-auto w-full max-w-[480px] rounded-2xl border border-line bg-surface p-8 shadow-auth-card">
          <header className="mb-6">
            <h1 className="text-[28px] leading-[1.2] font-bold text-balance text-ink">
              {text.title}
            </h1>
            <p className="mt-1 text-sm text-subtle">{text.subtitle}</p>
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
          <LoginFooter
            portal={form.portal}
            className="mt-3 text-sm"
            linkClass="inline-block rounded-md px-1 py-1.5"
          />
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
  const text = TEXT[form.portal];

  return (
    <AuthMobileShell lead={text.lead} title={text.title} subtitle={text.subtitle}>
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

      <LoginFooter
        portal={form.portal}
        className="text-[15px]"
        linkClass="inline-flex min-h-11 items-center rounded-lg px-1"
      />
    </AuthMobileShell>
  );
}

// Under the form: patients can sign up; clinic accounts get a way back to /login. The patient page
// never links to the clinic one: staff reach it from a bookmark or from /staff, /doctor, /admin.
function LoginFooter({
  portal,
  className,
  linkClass,
}: {
  portal: LoginPortal;
  className: string;
  linkClass: string;
}) {
  // "Create an account" keeps the page that sent the visitor here, so they return to it after.
  const { state } = useLocation();
  const link = cn(
    'font-semibold text-brand-link hover:underline focus-visible:ring-2 focus-visible:ring-brand-link focus-visible:outline-none',
    linkClass,
  );
  if (portal === 'clinic')
    return (
      <p className={cn('text-center text-subtle', className)}>
        Patient?{' '}
        <Link to="/login" className={link}>
          Use the patient sign-in
        </Link>
      </p>
    );
  return (
    <p className={cn('text-center text-subtle', className)}>
      New patient?{' '}
      <Link to="/register" state={state} className={link}>
        Create an account
      </Link>
    </p>
  );
}
