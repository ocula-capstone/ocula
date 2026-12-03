import { useNavigate } from 'react-router';
import { landingFor, useAuth, useFromState } from '@/features/auth/auth-context';
import { useState, type ChangeEvent } from 'react';
import { useForm, type FieldValues, type Path, type UseFormSetError } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { formatDateInput, isBirthDate, toIsoDate } from '@/lib/dates';
import { z } from 'zod';
import { normalizePhone } from '@/lib/phone';
import { ApiError, UNEXPECTED_ERROR } from '@/api/client';

// Form state and submit logic for the login and register screens: validation, the API call,
// server errors shown under the right field, and where to go after. The pages only lay them out.

const LOGIN_FIELDS = ['identifier', 'password'] as const;

// Form state and submit logic shared by the mobile and desktop login layouts.
export function useLoginForm() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const from = useFromState();
  const [formError, setFormError] = useState('');
  // onTouched: validate when the user leaves a field, same as the register form.
  const form = useForm<LoginValues>({ resolver: zodResolver(loginSchema), mode: 'onTouched' });
  const { setError } = form;

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError('');
    try {
      const user = await login(values);
      navigate(landingFor(user.role, from), { replace: true });
    } catch (err) {
      handleSubmitError(err, {
        setError,
        setFormError,
        fields: LOGIN_FIELDS,
        byCode: { invalid_credentials: 'Incorrect email, mobile number or password.' },
      });
    }
  });

  return { ...form, formError, onSubmit };
}

export type LoginForm = ReturnType<typeof useLoginForm>;

const REGISTER_FIELDS = ['fullName', 'email', 'phone', 'birthDate', 'password'] as const;
// Conflict error code -> the field it belongs under, and the message to show there.
const TAKEN = {
  email_taken: ['email', 'This email is already registered'],
  phone_taken: ['phone', 'This mobile number is already registered'],
} as const;

// Form state and submit logic shared by the mobile card and the desktop two-panel layouts.
export function useRegisterForm() {
  const navigate = useNavigate();
  // The page that sent the visitor here (the public Book an appointment link), so signing up returns to it.
  const from = useFromState();
  const { register: signUp } = useAuth();
  const [formError, setFormError] = useState<string | null>(null);

  const form = useForm<RegisterInput, unknown, RegisterValues>({
    resolver: zodResolver(registerSchema),
    mode: 'onTouched',
  });
  const { setError } = form;

  const onSubmit = form.handleSubmit(async ({ fullName, email, phone, birthDate, password }) => {
    setFormError(null);
    try {
      await signUp({ fullName, email, phone, birthDate, password });
      navigate(landingFor('patient', from), { replace: true });
    } catch (err) {
      handleSubmitError(err, { setError, setFormError, fields: REGISTER_FIELDS, byCode: TAKEN });
    }
  });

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

  return { ...form, formError, onSubmit, registerPassword, registerBirthDate };
}

export type RegisterForm = ReturnType<typeof useRegisterForm>;

// Same wording as the backend, so a mistake reads the same whichever page or server shows it.
// Trimmed first: phone keyboards often add a space after an autocompleted address.
const email = z.string().trim().pipe(z.email('Enter a valid email address'));
const newPassword = z.string().min(8, 'Use at least 8 characters');

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Enter email or mobile number'),
  password: z.string().min(1, 'Password is required'),
});

const confirmPassword = z.string().min(1, 'Confirm your password');

export const registerSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Enter your full name')
      .max(100, 'Use 100 characters or fewer'),
    email,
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
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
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

export type LoginValues = z.infer<typeof loginSchema>;
export type RegisterInput = z.input<typeof registerSchema>;
export type RegisterValues = z.output<typeof registerSchema>;
export type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordValues = z.infer<typeof resetPasswordSchema>;
export type ChangePasswordValues = z.infer<typeof changePasswordSchema>;

function tooManyAttempts(seconds?: number) {
  if (!seconds) return 'Too many attempts. Please wait a moment and try again.';
  const minutes = Math.ceil(seconds / 60);
  return `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`;
}

interface SubmitErrorOptions<T extends FieldValues> {
  setError: UseFormSetError<T>;
  setFormError: (message: string) => void;
  // This form's own field names. A server error for any other field is shown at the top instead.
  fields: readonly Path<T>[];
  // This form's known error codes: a string is shown as the form message; [field, message] is
  // shown under that field.
  byCode?: Record<string, string | readonly [Path<T>, string]>;
}

// What every auth form does when its submit fails.
export function handleSubmitError<T extends FieldValues>(
  err: unknown,
  { setError, setFormError, fields, byCode = {} }: SubmitErrorOptions<T>,
) {
  if (!(err instanceof ApiError)) {
    setFormError(UNEXPECTED_ERROR);
    return;
  }

  if (err.code === 'validation_failed') {
    const serverFields = Object.entries(err.fields ?? {});
    const isOnForm = ([name]: [string, string]) => (fields as readonly string[]).includes(name);
    const onForm = serverFields.filter(isOnForm);
    const elsewhere = serverFields.filter((entry) => !isOnForm(entry));

    onForm.forEach(([name, message], i) =>
      setError(name as Path<T>, { message }, { shouldFocus: i === 0 }),
    );
    // A message for a field this form does not have would be lost, so it goes at the top. With no
    // field at all, the server's own words beat "check the highlighted fields".
    if (elsewhere.length || !onForm.length) {
      setFormError(elsewhere.map(([, message]) => message).join(' ') || err.message);
    }
    return;
  }

  if (err.code === 'too_many_attempts') {
    setFormError(tooManyAttempts(err.retryAfter));
    return;
  }

  const known = Object.hasOwn(byCode, err.code) ? byCode[err.code] : undefined;
  if (typeof known === 'string') setFormError(known);
  else if (known) setError(known[0], { message: known[1] }, { shouldFocus: true });
  else setFormError(err.message);
}
