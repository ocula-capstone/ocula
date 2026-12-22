import { useNavigate } from 'react-router';
import {
  changePassword,
  forgotPassword,
  isCodeStep,
  resendLoginCode,
  resetPassword,
} from '@/api/auth';
import { ApiError, errorMessage } from '@/api/client';
import { landingFor, ROLE_HOME, useAuth, useFromState } from '@/features/auth/authContext';
import { rememberResetFrom } from '@/features/auth/savedLogin';
import { useEffect, useState, type ChangeEvent } from 'react';
import type { CodeStep, LoginPortal } from '@/types/auth';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { formatDateInput, isBirthDate, toIsoDate } from '@/lib/dates';
import { z } from 'zod';
import { handleSubmitError } from '@/lib/formErrors';
import { normalizePhone } from '@/lib/format';

// Form state and submit logic for the sign-in and password screens: validation, the API call,
// server errors shown under the right field, and where to go after. The pages only lay them out.

const LOGIN_FIELDS = ['identifier', 'password'] as const;

// Form state and submit logic shared by the mobile and desktop login layouts.
export function useLoginForm(portal: LoginPortal) {
  const { login } = useAuth();
  const navigate = useNavigate();
  const from = useFromState();
  const [formError, setFormError] = useState('');
  // Clinic accounts: the password was right and a code was emailed; the page shows the code step.
  const [codeStep, setCodeStep] = useState<CodeStep | null>(null);
  // onTouched: validate when the user leaves a field, same as the register form.
  const form = useForm<LoginValues>({ resolver: zodResolver(loginSchema), mode: 'onTouched' });
  const { setError } = form;

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError('');
    try {
      const res = await login({ ...values, portal });
      if (isCodeStep(res)) setCodeStep(res);
      else navigate(landingFor(res.role, from), { replace: true });
    } catch (err) {
      handleSubmitError(err, {
        setError,
        setFormError,
        fields: LOGIN_FIELDS,
        byCode: { invalid_credentials: 'Incorrect email, mobile number or password.' },
      });
    }
  });

  // The code can no longer be used (expired, too many tries): back to the password, saying why.
  const backToPassword = (message = '') => {
    setCodeStep(null);
    setFormError(message);
  };

  return { ...form, portal, formError, onSubmit, codeStep, setCodeStep, backToPassword };
}

export type LoginForm = ReturnType<typeof useLoginForm>;

// Seconds between code emails, as the server requires.
const RESEND_WAIT = 30;

// The second sign-in step for clinic accounts: the emailed 6-digit code, "remember this device"
// and Resend. `onRestart` goes back to the password with the reason; `onResent` takes the new step.
export function useLoginCodeForm({
  step,
  onRestart,
  onResent,
}: {
  step: CodeStep;
  onRestart: (message: string) => void;
  onResent: (step: CodeStep) => void;
}) {
  const { verifyLogin } = useAuth();
  const navigate = useNavigate();
  const from = useFromState();
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [wait, setWait] = useState(RESEND_WAIT);
  const [resending, setResending] = useState(false);
  const form = useForm<LoginCodeValues>({
    resolver: zodResolver(loginCodeSchema),
    defaultValues: { code: '', rememberDevice: false },
  });

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  // Both mean the challenge is over (a too_many_attempts with no wait closed it): sign in again.
  const isClosed = (err: unknown) =>
    err instanceof ApiError &&
    (err.code === 'code_expired' || (err.code === 'too_many_attempts' && !err.retryAfter));

  const onSubmit = form.handleSubmit(async ({ code, rememberDevice }) => {
    setFormError('');
    setNotice('');
    try {
      const user = await verifyLogin({ challengeId: step.challengeId, code, rememberDevice });
      navigate(landingFor(user.role, from), { replace: true });
    } catch (err) {
      if (isClosed(err)) onRestart((err as ApiError).message);
      // "That code is not right. 4 tries left." under the box.
      else
        handleSubmitError(err, {
          setError: form.setError,
          setFormError,
          fields: ['code'],
          byCode: { code_invalid: ['code'] },
        });
    }
  });

  const resend = async () => {
    setFormError('');
    setNotice('');
    setResending(true);
    try {
      onResent(await resendLoginCode(step.challengeId));
      setWait(RESEND_WAIT);
      setNotice('A new code was sent. Only the newest code works.');
    } catch (err) {
      if (isClosed(err)) onRestart((err as ApiError).message);
      else if (err instanceof ApiError && err.retryAfter) setWait(err.retryAfter);
      else setFormError(errorMessage(err));
    } finally {
      setResending(false);
    }
  };

  return { ...form, step, formError, notice, onSubmit, resend, resending, wait };
}

const REGISTER_FIELDS = [
  'fullName',
  'email',
  'phone',
  'birthDate',
  'password',
  'privacyConsent',
  'companyId',
] as const;
// Conflict error code -> the field it belongs under, and the message to show there.
const TAKEN = {
  email_taken: ['email', 'This email is already registered'],
  phone_taken: ['phone', 'This mobile number is already registered'],
} as const;

// Form state and submit logic shared by the mobile card and the desktop two-panel layouts.
// `company`: the /register/company page, where an employee must pick their company from the list.
export function useRegisterForm(company = false) {
  const navigate = useNavigate();
  // The page that sent the visitor here (the public Book an appointment link), so signing up
  // returns to it.
  const from = useFromState();
  const { register: signUp } = useAuth();
  const [formError, setFormError] = useState<string | null>(null);

  const form = useForm<RegisterInput, unknown, RegisterValues>({
    resolver: zodResolver(company ? companyRegisterSchema : registerSchema),
    mode: 'onTouched',
    defaultValues: { privacyConsent: false, companyId: '' },
  });
  const { setError } = form;

  const onSubmit = form.handleSubmit(
    async ({ fullName, email, phone, birthDate, password, companyId }) => {
      setFormError(null);
      try {
        // The schema only lets the form through with the box ticked; walk-ins send no company.
        await signUp({
          fullName,
          ...(email && { email }),
          phone,
          birthDate,
          password,
          privacyConsent: true,
          ...(companyId && { companyId }),
        });
        navigate(landingFor('patient', from), { replace: true });
      } catch (err) {
        handleSubmitError(err, { setError, setFormError, fields: REGISTER_FIELDS, byCode: TAKEN });
      }
    },
  );

  // Password field props. When the password changes, re-check "confirm" so a mismatch shows up, but
  // only once the user has typed in it: `deps` would also fire on blur and flag an untouched field.
  const registerPassword = () =>
    form.register('password', {
      onChange: () => {
        if (form.getValues('confirmPassword')) void form.trigger('confirmPassword');
      },
    });

  // Date of birth field props. The box is formatted before the form reads it, so what the form
  // stores is exactly what the person sees.
  const registerBirthDate = () => {
    const field = form.register('birthDate');
    return {
      ...field,
      onChange: (e: ChangeEvent<HTMLInputElement>) => {
        const deleting = (e.nativeEvent as InputEvent).inputType?.startsWith('delete') ?? false;
        e.target.value = formatDateInput(e.target.value, deleting);
        return field.onChange(e);
      },
    };
  };

  return { ...form, company, formError, onSubmit, registerPassword, registerBirthDate };
}

export type RegisterForm = ReturnType<typeof useRegisterForm>;

// Asks for a reset link, remembering the sign-in page it was asked from for the emailed link.
// `sentMessage` holds the server's answer once sent.
export function useForgotPasswordForm(signIn: string) {
  const [formError, setFormError] = useState('');
  const [sentMessage, setSentMessage] = useState('');
  const form = useForm<ForgotPasswordValues>({ resolver: zodResolver(forgotPasswordSchema) });

  const onSubmit = form.handleSubmit(async ({ email }) => {
    setFormError('');
    try {
      setSentMessage((await forgotPassword(email)).message);
      rememberResetFrom(signIn);
    } catch (err) {
      handleSubmitError(err, { setError: form.setError, setFormError, fields: ['email'] });
    }
  });

  return { ...form, formError, onSubmit, sentMessage };
}

// Sets a new password with the token from the emailed link. `done` once it is saved.
export function useResetPasswordForm(token: string) {
  const [formError, setFormError] = useState('');
  const [done, setDone] = useState(false);
  const form = useForm<ResetPasswordValues>({ resolver: zodResolver(resetPasswordSchema) });

  const onSubmit = form.handleSubmit(async ({ newPassword }) => {
    setFormError('');
    try {
      await resetPassword({ token, newPassword });
      setDone(true);
    } catch (err) {
      handleSubmitError(err, {
        setError: form.setError,
        setFormError,
        fields: ['newPassword', 'confirmPassword'],
        byCode: {
          invalid_or_expired_token: 'This reset link is invalid or has expired. Request a new one.',
        },
      });
    }
  });

  return { ...form, formError, onSubmit, done };
}

// Changes the signed-in user's password. A user forced to change it (a temporary password) goes to
// their home once done; anyone else stays, with `done` set and the boxes cleared.
export function useChangePasswordForm() {
  const { user, passwordChanged } = useAuth();
  const navigate = useNavigate();
  const [formError, setFormError] = useState('');
  const [done, setDone] = useState(false);
  const form = useForm<ChangePasswordValues>({ resolver: zodResolver(changePasswordSchema) });

  const onSubmit = form.handleSubmit(async ({ currentPassword, newPassword }) => {
    setFormError('');
    setDone(false);
    try {
      await changePassword({ currentPassword, newPassword });
      passwordChanged();
      // `user` is this render's snapshot, so it still shows the old flag here. A forced user has
      // no menu to leave this page with, so send them to their home.
      if (user?.mustChangePassword) {
        navigate(ROLE_HOME[user.role], { replace: true });
        return;
      }
      form.reset();
      setDone(true);
    } catch (err) {
      handleSubmitError(err, {
        setError: form.setError,
        setFormError,
        fields: ['currentPassword', 'newPassword', 'confirmPassword'],
        byCode: { wrong_current_password: ['currentPassword', 'Current password is incorrect'] },
      });
    }
  });

  return { ...form, formError, onSubmit, done };
}

// Same wording as the backend, so a mistake reads the same whichever page or server shows it.
// Trimmed first: phone keyboards often add a space after an autocompleted address.
const email = z.string().trim().pipe(z.email('Enter a valid email address'));
const newPassword = z.string().min(8, 'Use at least 8 characters');

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Enter email or mobile number'),
  password: z.string().min(1, 'Password is required'),
});

// Spaces are dropped, as the server does: codes are often pasted as "123 456".
const loginCodeSchema = z.object({
  code: z
    .string()
    .transform((v) => v.replace(/\s/g, ''))
    .pipe(z.string().regex(/^\d{6}$/, 'Enter the 6-digit code.')),
  rememberDevice: z.boolean(),
});

const confirmPassword = z.string().min(1, 'Confirm your password');

export const registerSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Enter your full name')
      .max(100, 'Use 100 characters or fewer'),
    // Optional, as on the server: an empty box sends none.
    email: z
      .string()
      .trim()
      .transform((v) => v || undefined)
      .pipe(z.email('Enter a valid email address').optional()),
    // Both layouts show "+63" as a fixed prefix (user types 9XX XXX XXXX). A typed +63 or 0 prefix,
    // with optional spaces/dashes, is also accepted. Always sent as +639XXXXXXXXX.
    phone: z
      .string()
      .transform((v) => normalizePhone(v) ?? '')
      .pipe(z.string().min(1, 'Enter valid 10-digit number')),
    // Typed as mm/dd/yyyy; sent to the API as YYYY-MM-DD.
    birthDate: z
      .string()
      .transform((v) => toIsoDate(v) ?? '')
      .pipe(z.string().refine((v) => isBirthDate(v), 'Enter date of birth')),
    password: newPassword,
    confirmPassword: z.string().min(1, 'Re-enter your password'),
    privacyConsent: z.boolean().refine(Boolean, 'Agree to the Data Privacy Notice to continue'),
    // The company picked on /register/company; none for walk-ins.
    companyId: z.string().optional(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

const companyRegisterSchema = registerSchema.refine((v) => Boolean(v.companyId), {
  message: 'Choose your company from the list.',
  path: ['companyId'],
});

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z
  .object({ newPassword, confirmPassword })
  .refine((v) => v.newPassword === v.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword,
    confirmPassword,
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

type LoginValues = z.infer<typeof loginSchema>;
type LoginCodeValues = z.output<typeof loginCodeSchema>;
type RegisterInput = z.input<typeof registerSchema>;
type RegisterValues = z.output<typeof registerSchema>;
type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>;
type ResetPasswordValues = z.infer<typeof resetPasswordSchema>;
type ChangePasswordValues = z.infer<typeof changePasswordSchema>;
