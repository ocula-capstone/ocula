import { useLoginCodeForm, useLoginForm, type LoginForm } from '@/features/auth/forms';
import { Navigate, Link, useLocation } from 'react-router';
import { IDLE_MS, signedOutIdle } from '@/features/auth/useIdleLogout';
import { landingFor, LOGIN_PATH, useAuth, useFromState } from '@/features/auth/authContext';
import { textLink } from '@/components/buttons';
import { cn } from '@/lib/utils';
import type { LoginPortal } from '@/types/auth';
import { useIsDesktop } from '@/lib/useMediaQuery';
import { useState } from 'react';
import { KeyRound, Lock, Mail } from 'lucide-react';
import { AuthFrame, AuthMessages } from '@/features/auth/AuthLayout';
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

const LINK = cn(
  textLink,
  'px-1 disabled:cursor-not-allowed disabled:text-subtle disabled:no-underline',
);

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
    <AuthFrame desktop={desktop} forPatients={portal === 'patient'} {...TEXT[portal]}>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
        <AuthMessages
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
      <LoginFooter portal={portal} desktop={desktop} />
    </AuthFrame>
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
    <AuthFrame
      desktop={desktop}
      forPatients={false}
      brand="Clinic accounts confirm each sign-in with a code sent by email."
      lead="One more step to sign in."
      title="Check your email"
      subtitle={`We sent a 6-digit code to ${step.sentTo}. It works for ${Math.round(step.expiresIn / 60)} minutes.`}
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
        <AuthMessages error={formError} notice={notice} />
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
    </AuthFrame>
  );
}

// Under the form: patients can sign up; clinic accounts get a way back to /login. The patient page
// never links to the clinic one: staff reach it from the landing page or from /staff, /doctor, /admin.
function LoginFooter({ portal, desktop }: { portal: LoginPortal; desktop: boolean }) {
  // "Create an account" keeps the page that sent the visitor here, so they return to it after.
  const { state } = useLocation();
  return (
    // The phone shell spaces its own parts; the desktop card needs the gap.
    <p className={cn('text-center text-sm text-subtle', desktop && 'mt-3')}>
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
