import { useRegisterForm, type RegisterForm } from '@/features/auth/forms';
import { Navigate, Link, useLocation } from 'react-router';
import { landingFor, LOGIN_PATH, useAuth, useFromState } from '@/features/auth/authContext';
import { useIsDesktop } from '@/lib/useMediaQuery';
import { useState } from 'react';
import { Building2, CalendarDays, Check, Lock, Mail, Phone, User } from 'lucide-react';
import { useWatch } from 'react-hook-form';
import { errorMessage } from '@/api/client';
import { AuthFooter, AuthFrame, AuthMessages } from '@/features/auth/AuthLayout';
import {
  AuthField,
  ConsentCheck,
  MobileSubmitButton,
  ShowToggle,
} from '@/features/auth/AuthFields';
import { useCompanySearch } from '@/features/companies/useCompanies';
import { textLink } from '@/components/buttons';

// Phones see the navy-header card; 1024px and wider see the two-panel web layout.
// The form state lives here, so resizing across 1024px keeps what the user typed.
// `company`: /register/company, for employees on a field-work day (from the poster or QR code).
export function RegisterPage({ company = false }: { company?: boolean }) {
  const { user, isLoading } = useAuth();
  const form = useRegisterForm(company);
  const desktop = useIsDesktop();
  const from = useFromState();
  if (isLoading) return null; // no flash of the form while the session is restored
  if (user) return <Navigate to={landingFor(user.role, from)} replace />;
  return <RegisterScreen form={form} desktop={desktop} />;
}

// From 1280px the form pairs Email/Contact and Password/Confirm so the page fits one screen.
const PAIR = 'grid grid-cols-1 gap-x-4 gap-y-3 xl:grid-cols-2';

// The sign-up form, in the frame for the screen size.
export function RegisterScreen({ form, desktop }: { form: RegisterForm; desktop: boolean }) {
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
  const [shown, setShown] = useState({ password: false, confirm: false });
  const [password, confirmPassword] = useWatch({ control, name: ['password', 'confirmPassword'] });
  // Green only when the passwords match AND the password itself is valid.
  const passwordsMatch =
    !!confirmPassword && password === confirmPassword && (password ?? '').length >= 8;
  const toggle = (key: 'password' | 'confirm', noun: string) => {
    const props = {
      shown: shown[key],
      onToggle: () => setShown((s) => ({ ...s, [key]: !s[key] })),
    };
    return <ShowToggle phone={!desktop} collapse label={noun} {...props} />;
  };

  return (
    <AuthFrame
      desktop={desktop}
      wide
      lead="Create an account to access prescriptions & book visits."
      title="Create Patient Account"
      subtitle={subtitleOf(form)}
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
        <AuthMessages error={formError ?? ''} />
        {form.company && <CompanyField form={form} desktop={desktop} />}
        <AuthField
          phone={!desktop}
          label="Full Name"
          icon={User}
          autoComplete="name"
          placeholder="e.g. Maria Santos"
          error={errors.fullName?.message}
          {...register('fullName')}
        />
        <AuthField
          phone={!desktop}
          label="Email Address (optional)"
          icon={Mail}
          type="email"
          autoComplete="email"
          placeholder="Enter your email address"
          error={errors.email?.message}
          {...register('email')}
        />
        <div className={PAIR}>
          <AuthField
            phone={!desktop}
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
          <AuthField
            phone={!desktop}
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
        <div className={PAIR}>
          <AuthField
            phone={!desktop}
            label="Password"
            icon={Lock}
            type={shown.password ? 'text' : 'password'}
            autoComplete="new-password"
            placeholder="Create a password"
            helper="At least 8 characters"
            error={errors.password?.message}
            trailing={toggle('password', 'password')}
            {...registerPassword()}
          />
          <AuthField
            phone={!desktop}
            label="Confirm Password"
            icon={Check}
            iconClassName={passwordsMatch ? 'text-success' : undefined}
            type={shown.confirm ? 'text' : 'password'}
            autoComplete="new-password"
            placeholder="Re-enter password"
            error={errors.confirmPassword?.message}
            trailing={toggle('confirm', 'confirm password')}
            {...register('confirmPassword')}
          />
        </div>
        <span role="status" className="sr-only">
          {passwordsMatch ? 'Passwords match' : ''}
        </span>
        <ConsentCheck error={errors.privacyConsent?.message} {...register('privacyConsent')} />
        <MobileSubmitButton
          pending={isSubmitting}
          label="Create Account"
          pendingLabel="Creating account…"
        />
      </form>
      <AuthFooter desktop={desktop}>
        {!form.company && (
          <p>
            Here for your company's eye check?{' '}
            <Link to="/register/company" className={textLink}>
              Sign up with your company
            </Link>
          </p>
        )}
        <p>
          Already have an account?{' '}
          <Link to={LOGIN_PATH.patient} state={state} className={textLink}>
            Log In
          </Link>
        </p>
      </AuthFooter>
    </AuthFrame>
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
  const matches = search.data ?? [];
  return (
    <div className="flex flex-col">
      <AuthField
        phone={!desktop}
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
                    className="min-h-11 w-full px-3.5 text-left text-sm text-ink hover:bg-page focus-visible:bg-page focus-visible:ring-2 focus-visible:ring-brand-link focus-visible:outline-none focus-visible:ring-inset"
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
