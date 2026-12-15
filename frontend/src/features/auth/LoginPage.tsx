import { useLoginCodeForm, useLoginForm, type LoginForm } from '@/features/auth/forms';
import { Navigate, Link, useLocation } from 'react-router';
import { IDLE_MS, signedOutIdle } from '@/features/auth/useIdleLogout';
import { landingFor, LOGIN_PATH, useAuth, useFromState } from '@/features/auth/authContext';
import { cn } from '@/lib/utils';
import type { LoginPortal } from '@/types/auth';
import { useIsDesktop } from '@/lib/useMediaQuery';
import { useState, type ReactNode } from 'react';
import { KeyRound, Lock, Mail } from 'lucide-react';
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
  const desktop = useIsDesktop();
  if (isLoading) return null; // no flash of the form while the session is restored
  if (user) return <Navigate to={landingFor(user.role, from)} replace />;
  return form.codeStep ? (
    <LoginCodeStep login={form} desktop={desktop} />
  ) : (
    <PasswordStep form={form} desktop={desktop} />
  );
}

// The page around a step: the brand panel and a card on wide screens, the navy shell on phones.
function Frame({
  desktop,
  forPatients,
  brand,
  lead,
  title,
  subtitle,
  children,
}: {
  desktop: boolean;
  forPatients: boolean;
  brand: string;
  lead: string;
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  if (!desktop)
    return (
      <AuthMobileShell lead={lead} title={title} subtitle={subtitle}>
        {children}
      </AuthMobileShell>
    );
  return (
    <div className="flex min-h-screen font-sans">
      <BrandPanel description={brand} forPatients={forPatients} />
      <main className="flex flex-1 flex-col justify-center bg-page px-10 py-8">
        <div className="mx-auto w-full max-w-[480px] rounded-2xl border border-line bg-surface p-8 shadow-auth-card">
          <header className="mb-6">
            <h1 className="text-[28px] leading-[1.2] font-bold text-balance text-ink">{title}</h1>
            <p className="mt-1 text-sm text-subtle">{subtitle}</p>
          </header>
          {children}
        </div>
      </main>
    </div>
  );
}

// The error, or else a notice, above a form.
function Messages({ error, notice }: { error: string; notice?: string | false }) {
  if (error)
    return (
      <p
        role="alert"
        className="rounded-xl border border-danger-line bg-danger-soft p-3.5 text-sm text-danger-ink"
      >
        {error}
      </p>
    );
  return notice ? (
    <p role="status" className="rounded-xl border border-line bg-page p-3.5 text-sm text-ink">
      {notice}
    </p>
  ) : null;
}

const LINK =
  'inline-flex min-h-11 items-center rounded-lg px-1 text-sm font-semibold text-brand-link hover:underline focus-visible:ring-2 focus-visible:ring-brand-link focus-visible:outline-none disabled:cursor-not-allowed disabled:text-subtle disabled:no-underline';

// Email or mobile number and password.
function PasswordStep({ form, desktop }: { form: LoginForm; desktop: boolean }) {
  const { state } = useLocation();
  const {
    register,
    formState: { errors, isSubmitting },
    formError,
    onSubmit,
    portal,
  } = form;
  const [shown, setShown] = useState(false);
  const Field = desktop ? IconField : MobileField;
  const toggle = { shown, onToggle: () => setShown((v) => !v) };
  return (
    <Frame desktop={desktop} forPatients={portal === 'patient'} {...TEXT[portal]}>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
        <Messages
          error={formError}
          notice={
            signedOutIdle(state) &&
            `You were signed out after ${IDLE_MS / 60_000} minutes without activity.`
          }
        />
        <Field
          label="Email or Mobile Number"
          icon={Mail}
          type="text"
          autoComplete="username"
          placeholder="Enter your email or mobile number"
          error={errors.identifier?.message}
          {...register('identifier')}
        />
        <Field
          label="Password"
          icon={Lock}
          type={shown ? 'text' : 'password'}
          autoComplete="current-password"
          placeholder="Enter your password"
          error={errors.password?.message}
          trailing={
            desktop ? (
              <ShowToggle label="password" {...toggle} />
            ) : (
              <MobileShowToggle noun="password" {...toggle} />
            )
          }
          {...register('password')}
        />
        <Link
          to="/forgot-password"
          state={{ signIn: LOGIN_PATH[portal] }}
          className={cn(LINK, '-mt-3 self-end')}
        >
          Forgot your password?
        </Link>
        <MobileSubmitButton pending={isSubmitting} label="Sign In" pendingLabel="Signing in…" />
      </form>
      <LoginFooter portal={portal} />
    </Frame>
  );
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
  } = useLoginCodeForm({
    step: login.codeStep!,
    onRestart: login.backToPassword,
    onResent: login.setCodeStep,
  });
  const Field = desktop ? IconField : MobileField;
  return (
    <Frame
      desktop={desktop}
      forPatients={false}
      brand="Clinic accounts confirm each sign-in with a code sent by email."
      lead="One more step to sign in."
      title="Check your email"
      subtitle={`We sent a 6-digit code to ${step.sentTo}. It works for ${Math.round(step.expiresIn / 60)} minutes.`}
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
        <Messages error={formError} notice={notice} />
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
          <button type="button" onClick={resend} disabled={wait > 0 || resending} className={LINK}>
            {wait > 0 ? `Resend code in ${wait} s` : resending ? 'Sending…' : 'Resend code'}
          </button>
          <button type="button" onClick={() => login.backToPassword()} className={LINK}>
            Use another account
          </button>
        </div>
      </form>
    </Frame>
  );
}

// Under the form: patients can sign up; clinic accounts get a way back to /login. The patient page
// never links to the clinic one: staff reach it from the landing page or from /staff, /doctor, /admin.
function LoginFooter({ portal }: { portal: LoginPortal }) {
  // "Create an account" keeps the page that sent the visitor here, so they return to it after.
  const { state } = useLocation();
  return (
    <p className="mt-3 text-center text-sm text-subtle">
      {portal === 'clinic' ? 'Patient? ' : 'New patient? '}
      {portal === 'clinic' ? (
        <Link to={LOGIN_PATH.patient} className={LINK}>
          Use the patient sign-in
        </Link>
      ) : (
        <Link to="/register" state={state} className={LINK}>
          Create an account
        </Link>
      )}
    </p>
  );
}
