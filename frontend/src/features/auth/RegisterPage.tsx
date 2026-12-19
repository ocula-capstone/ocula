import { useRegisterForm, type RegisterForm } from '@/features/auth/forms';
import { Navigate, Link, useLocation } from 'react-router';
import { landingFor, LOGIN_PATH, useAuth, useFromState } from '@/features/auth/authContext';
import { useIsDesktop } from '@/lib/useMediaQuery';
import { useState } from 'react';
import {
  Building2,
  CalendarDays,
  Check,
  LoaderCircle,
  Lock,
  Mail,
  Phone,
  User,
} from 'lucide-react';
import { errorMessage } from '@/api/client';
import { useCompanySearch } from '@/features/companies/useCompanies';
import { useWatch } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { BrandPanel, AuthMobileShell } from '@/features/auth/AuthLayout';
import {
  ConsentCheck,
  IconField,
  ShowToggle,
  MobileField,
  MobileShowToggle,
  MobileSubmitButton,
} from '@/features/auth/AuthFields';

// Phones see the navy-header card; 1024px and wider see the two-panel web layout.
// The form state lives here, so resizing across 1024px keeps what the user typed.
// `company`: /register/company, for employees on a field-work day (from the poster or QR code).
export function RegisterPage({ company = false }: { company?: boolean }) {
  const { user, isLoading } = useAuth();
  const form = useRegisterForm(company);
  const isDesktop = useIsDesktop();
  const from = useFromState();
  if (isLoading) return null; // no flash of the form while the session is restored
  if (user) return <Navigate to={landingFor(user.role, from)} replace />;
  return isDesktop ? <RegisterDesktop form={form} /> : <RegisterMobile form={form} />;
}

// Web view (1024px and wider): dark brand panel on the left, the form on the right.
// From 1280px the form pairs Email/Contact and Password/Confirm so the page fits one screen.
function RegisterDesktop({ form }: { form: RegisterForm }) {
  // "Log In" keeps the page that sent the visitor here, so they return to it after signing in.
  const { state } = useLocation();
  const {
    register,
    registerPassword,
    registerBirthDate,
    control,
    formState: { errors, isSubmitting },
    formError,
    onSubmit,
  } = form;
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [password, confirmPassword] = useWatch({ control, name: ['password', 'confirmPassword'] });
  // Green only when the passwords match AND the password itself is valid.
  const passwordsMatch =
    !!confirmPassword && password === confirmPassword && (password ?? '').length >= 8;

  return (
    <div className="flex min-h-screen font-sans">
      <BrandPanel />
      <main className="flex flex-1 flex-col justify-center bg-page px-10 py-8">
        <div className="mx-auto w-full max-w-[640px] rounded-2xl border border-line bg-surface p-8 shadow-auth-card">
          <header className="mb-6">
            <h1 className="text-[28px] leading-[1.2] font-bold text-balance text-ink">
              Create Patient Account
            </h1>
            <p className="mt-1 text-sm text-subtle">{subtitleOf(form)}</p>
          </header>
          <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
            {formError && (
              <div
                role="alert"
                className="rounded-xl border border-danger-line bg-danger-soft p-3.5 text-[13px] text-danger-ink"
              >
                {formError}
              </div>
            )}
            {form.company && <CompanyField form={form} desktop />}
            <IconField
              label="Full Name"
              icon={User}
              autoComplete="name"
              placeholder="e.g. Maria Santos"
              error={errors.fullName?.message}
              {...register('fullName')}
            />
            <IconField
              label="Email Address"
              icon={Mail}
              type="email"
              autoComplete="email"
              placeholder="Enter your email address"
              error={errors.email?.message}
              {...register('email')}
            />
            <div className="grid grid-cols-1 gap-x-4 gap-y-3 xl:grid-cols-2">
              <IconField
                label="Contact Number"
                icon={Phone}
                prefix="+63"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                placeholder="9XX XXX XXXX"
                error={errors.phone?.message}
                {...register('phone')}
              />
              <IconField
                label="Date of Birth"
                icon={CalendarDays}
                type="text"
                inputMode="numeric"
                maxLength={10}
                autoComplete="bday"
                placeholder="mm/dd/yyyy"
                error={errors.birthDate?.message}
                {...registerBirthDate()}
              />
            </div>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3 xl:grid-cols-2">
              <IconField
                label="Password"
                icon={Lock}
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Create a password"
                helper="At least 8 characters"
                error={errors.password?.message}
                trailing={
                  <ShowToggle
                    collapse
                    shown={showPassword}
                    label="password"
                    onToggle={() => setShowPassword((v) => !v)}
                  />
                }
                {...registerPassword()}
              />
              <IconField
                label="Confirm Password"
                icon={Check}
                iconClassName={passwordsMatch ? 'text-success' : undefined}
                type={showConfirm ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Re-enter password"
                error={errors.confirmPassword?.message}
                trailing={
                  <ShowToggle
                    collapse
                    shown={showConfirm}
                    label="confirm password"
                    onToggle={() => setShowConfirm((v) => !v)}
                  />
                }
                {...register('confirmPassword')}
              />
            </div>
            <span role="status" className="sr-only">
              {passwordsMatch ? 'Passwords match' : ''}
            </span>
            <ConsentCheck error={errors.privacyConsent?.message} {...register('privacyConsent')} />
            <Button
              type="submit"
              disabled={isSubmitting}
              className="mt-3 h-12 w-full rounded-xl bg-action text-base font-semibold text-white shadow-[0_2px_8px_-2px_color-mix(in_oklab,var(--color-action)_35%,transparent)] hover:bg-action-hover"
            >
              {isSubmitting && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
              {isSubmitting ? 'Creating account…' : 'Create Account'}
            </Button>
          </form>
          {!form.company && <CompanyLink className="mt-3 text-sm" />}
          <p className="mt-3 text-center text-sm text-subtle">
            Already have an account?{' '}
            <Link
              to={LOGIN_PATH.patient}
              state={state}
              className="inline-block rounded-md px-1 py-1.5 font-semibold text-brand-link hover:underline focus-visible:ring-2 focus-visible:ring-brand-link focus-visible:outline-none"
            >
              Log In
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}

// Phone-width view: a navy header and a white sheet with rounded top corners.
export function RegisterMobile({ form }: { form: RegisterForm }) {
  // "Log In" keeps the page that sent the visitor here, so they return to it after signing in.
  const { state } = useLocation();
  const {
    register,
    registerPassword,
    registerBirthDate,
    formState: { errors, isSubmitting },
    formError,
    onSubmit,
  } = form;
  const [showPw, setShowPw] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  return (
    <AuthMobileShell
      lead="Create an account to access prescriptions & book visits."
      title="Create Patient Account"
      subtitle={subtitleOf(form)}
    >
      {formError && (
        <div
          role="alert"
          className="rounded-xl border border-danger-line bg-danger-soft px-4 py-3 text-sm font-medium text-danger-ink"
        >
          {formError}
        </div>
      )}

      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
        {form.company && <CompanyField form={form} desktop={false} />}
        <MobileField
          label="Full Name"
          icon={User}
          autoComplete="name"
          placeholder="e.g. Maria Santos"
          error={errors.fullName?.message}
          {...register('fullName')}
        />
        <MobileField
          label="Email Address"
          icon={Mail}
          type="email"
          autoComplete="email"
          placeholder="Enter your email address"
          error={errors.email?.message}
          {...register('email')}
        />
        <MobileField
          label="Contact Number"
          icon={Phone}
          prefix="+63"
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          placeholder="9XX XXX XXXX"
          error={errors.phone?.message}
          {...register('phone')}
        />
        <MobileField
          label="Date of Birth"
          icon={CalendarDays}
          type="text"
          inputMode="numeric"
          maxLength={10}
          autoComplete="bday"
          placeholder="mm/dd/yyyy"
          error={errors.birthDate?.message}
          {...registerBirthDate()}
        />
        <MobileField
          label="Password"
          icon={Lock}
          type={showPw ? 'text' : 'password'}
          autoComplete="new-password"
          placeholder="Create a password"
          helper="At least 8 characters"
          error={errors.password?.message}
          trailing={
            <MobileShowToggle
              shown={showPw}
              noun="password"
              onToggle={() => setShowPw((s) => !s)}
            />
          }
          {...registerPassword()}
        />
        <MobileField
          label="Confirm Password"
          icon={Check}
          type={showConfirm ? 'text' : 'password'}
          autoComplete="new-password"
          placeholder="Re-enter password"
          error={errors.confirmPassword?.message}
          trailing={
            <MobileShowToggle
              shown={showConfirm}
              noun="confirm password"
              onToggle={() => setShowConfirm((s) => !s)}
            />
          }
          {...register('confirmPassword')}
        />
        <ConsentCheck error={errors.privacyConsent?.message} {...register('privacyConsent')} />
        <MobileSubmitButton
          pending={isSubmitting}
          label="Create Account"
          pendingLabel="Creating account…"
        />
      </form>

      {!form.company && <CompanyLink className="text-[15px]" />}
      <p className="text-center text-[15px] text-subtle">
        Already have an account?{' '}
        <Link
          to={LOGIN_PATH.patient}
          state={state}
          className="inline-flex min-h-11 items-center rounded-lg px-1 font-semibold text-brand-link hover:underline focus-visible:ring-2 focus-visible:ring-brand-link focus-visible:outline-none"
        >
          Log In
        </Link>
      </p>
    </AuthMobileShell>
  );
}

const subtitleOf = (form: RegisterForm) =>
  form.company
    ? 'For employees of a company the clinic is visiting.'
    : "Join MRB Optical Clinic's patient portal.";

// The company box on /register/company: type 3 letters, then tap the company in the list. Typing
// again after a pick drops the pick, so only a listed company is ever sent.
function CompanyField({ form, desktop }: { form: RegisterForm; desktop: boolean }) {
  const [text, setText] = useState('');
  const picked = useWatch({ control: form.control, name: 'companyId' });
  const search = useCompanySearch(picked ? '' : text);
  const Field = desktop ? IconField : MobileField;
  const matches = search.data ?? [];
  return (
    <div className="flex flex-col">
      <Field
        label="Company"
        icon={Building2}
        name="companyId"
        autoComplete="organization"
        placeholder="Type 3 letters of your company"
        value={text}
        error={form.formState.errors.companyId?.message}
        onChange={(e) => {
          setText(e.target.value);
          if (picked) form.setValue('companyId', '');
        }}
      />
      {!picked && text.trim().length >= 3 && (
        <div className="-mt-1 mb-2">
          {search.error ? (
            <p className="text-xs text-danger-ink">{errorMessage(search.error)}</p>
          ) : matches.length > 0 ? (
            <ul className="overflow-hidden rounded-xl border border-line">
              {matches.map((c) => (
                <li key={c.id} className="border-b border-line last:border-0">
                  <button
                    type="button"
                    onClick={() => {
                      setText(c.name);
                      form.setValue('companyId', c.id, { shouldValidate: true });
                    }}
                    className="min-h-11 w-full px-3.5 text-left text-sm text-ink hover:bg-page focus-visible:bg-page focus-visible:outline-none"
                  >
                    {c.name}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            search.isSuccess && (
              <p className="text-xs text-subtle">
                No company found. Ask the clinic staff to add it.
              </p>
            )
          )}
        </div>
      )}
    </div>
  );
}

// On the walk-in sign-up: employees who landed here go to the page that asks for their company.
function CompanyLink({ className }: { className: string }) {
  return (
    <p className={`text-center text-subtle ${className}`}>
      Here for your company's eye check?{' '}
      <Link
        to="/register/company"
        className="inline-flex min-h-11 items-center rounded-lg px-1 font-semibold text-brand-link hover:underline focus-visible:ring-2 focus-visible:ring-brand-link focus-visible:outline-none"
      >
        Sign up with your company
      </Link>
    </p>
  );
}
