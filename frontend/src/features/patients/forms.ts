import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm, type FieldErrors, type UseFormRegister } from 'react-hook-form';
import { z } from 'zod';
import { createPatient, givePortalAccess, updatePatient } from '@/api/patients';
import { useBranch } from '@/features/branches/branchContext';
import { isBirthDate } from '@/lib/dates';
import { handleSubmitError } from '@/lib/formErrors';
import { formatPhone, normalizePhone } from '@/lib/phone';
import { showUndo } from '@/lib/undoToast';
import type { PatientDetails } from '@/types/clinic';

// The patient forms (new patient, edit details, give a login): their checks, with the server's
// limits and wording, and their submit. The dialogs in PatientDialogs only lay them out.

const PHONE_MESSAGE = 'Enter a valid mobile number, e.g. 0917 123 4567';
// An empty box clears the field (null); anything typed is trimmed and kept to the server's limit.
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use ${max} characters or fewer`)
    .transform((v) => v || null);

export const detailsSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(1, 'Enter the full name.')
    .max(120, 'Use 120 characters or fewer'),
  phone: z
    .string()
    .trim()
    .refine((v) => v === '' || normalizePhone(v) !== null, PHONE_MESSAGE)
    .transform((v) => (v === '' ? null : normalizePhone(v))),
  birthDate: z
    .string()
    .refine((v) => v === '' || isBirthDate(v), 'Enter a date in the past.')
    .transform((v) => v || null),
  sex: z.enum(['', 'male', 'female']).transform((v) => v || null),
  address: optionalText(300),
  occupation: optionalText(120),
  companyName: optionalText(120),
  notes: optionalText(2000),
});
type DetailsInput = z.input<typeof detailsSchema>;
type DetailsValues = z.output<typeof detailsSchema>;
const DETAILS_FIELDS = Object.keys(detailsSchema.shape) as (keyof DetailsInput)[];
// What the shared details boxes need from either form.
export type DetailsFieldsProps = {
  register: UseFormRegister<DetailsInput>;
  errors: FieldErrors<DetailsInput>;
};

// A new file must have its birth date (the clinic's rule; the server takes it as optional).
const newPatientSchema = detailsSchema.extend({
  birthDate: z.string().refine((v) => isBirthDate(v), 'Enter the birth date (a day in the past).'),
});
type NewPatientValues = z.output<typeof newPatientSchema>;

// The boxes start from the file as it is.
const detailsOf = (p: PatientDetails): DetailsInput => ({
  fullName: p.name,
  phone: p.phone ? formatPhone(p.phone) : '',
  birthDate: p.birthDate ?? '',
  sex: p.sex === 'Male' ? 'male' : p.sex === 'Female' ? 'female' : '',
  address: p.address ?? '',
  occupation: p.occupation ?? '',
  companyName: p.company ?? '',
  notes: p.notes ?? '',
});

// Saves the edited file (PATCH /patients/:id), refreshes the record and the list, then `onSaved`.
export function useEditDetailsForm(patient: PatientDetails, onSaved: () => void) {
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState('');
  const form = useForm<DetailsInput, unknown, DetailsValues>({
    resolver: zodResolver(detailsSchema),
    mode: 'onTouched',
    defaultValues: detailsOf(patient),
  });

  const onSubmit = form.handleSubmit(async (changes) => {
    setFormError('');
    try {
      await updatePatient(patient.id, changes);
      await queryClient.invalidateQueries({ queryKey: ['patients'] });
      showUndo(`${changes.fullName}'s details saved`);
      onSaved();
    } catch (err) {
      handleSubmitError(err, { setError: form.setError, setFormError, fields: DETAILS_FIELDS });
    }
  });

  return { ...form, formError, onSubmit };
}

// Opens a new file (POST /patients) at the branch being worked in, refreshes the list, then
// `onCreated` with the new file's id and name (the screen opens its record, or picks it).
export function useNewPatientForm(onCreated: (id: string, name: string) => void) {
  const queryClient = useQueryClient();
  const { current } = useBranch();
  const [formError, setFormError] = useState('');
  // The patient signed the Data Privacy form (it can also be recorded later on the record).
  const [consented, setConsented] = useState(false);
  const form = useForm<DetailsInput, unknown, NewPatientValues>({
    resolver: zodResolver(newPatientSchema),
    mode: 'onTouched',
    defaultValues: Object.fromEntries(DETAILS_FIELDS.map((f) => [f, ''])) as DetailsInput,
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError('');
    try {
      const id = await createPatient({
        ...values,
        homeBranchId: current?.id ?? null,
        ...(consented && { privacyConsent: true as const }),
      });
      await queryClient.invalidateQueries({ queryKey: ['patients'] });
      showUndo(`${values.fullName}'s file created`);
      onCreated(id, values.fullName);
    } catch (err) {
      handleSubmitError(err, { setError: form.setError, setFormError, fields: DETAILS_FIELDS });
    }
  });

  return { ...form, formError, onSubmit, consented, setConsented };
}

export const loginSchema = z.object({
  phone: z
    .string()
    .refine((v) => normalizePhone(v) !== null, PHONE_MESSAGE)
    .transform((v) => normalizePhone(v) ?? ''),
  // Optional: lets the patient use "Forgot password" later.
  email: z
    .string()
    .trim()
    .refine((v) => v === '' || z.email().safeParse(v).success, 'Enter a valid email address.')
    .transform((v) => v.toLowerCase() || undefined),
});
type LoginInput = z.input<typeof loginSchema>;
type LoginValues = z.output<typeof loginSchema>;

const LOGIN_TAKEN = {
  already_has_account: 'This patient already has a login.',
  phone_taken: ['phone', 'Another account already uses this mobile number'],
  email_taken: ['email', 'Another account already uses this email'],
} as const;

// Gives a file its login (POST /patients/:id/portal-access). On success `password` holds the
// one-time password to hand to the patient, shown once.
export function useGiveLoginForm(patient: PatientDetails) {
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState('');
  const [password, setPassword] = useState<string | null>(null);
  const form = useForm<LoginInput, unknown, LoginValues>({
    resolver: zodResolver(loginSchema),
    mode: 'onTouched',
    defaultValues: { phone: patient.phone ? formatPhone(patient.phone) : '', email: '' },
  });

  const onSubmit = form.handleSubmit(async (login) => {
    setFormError('');
    try {
      setPassword(await givePortalAccess(patient.id, login));
      void queryClient.invalidateQueries({ queryKey: ['patients'] });
    } catch (err) {
      handleSubmitError(err, {
        setError: form.setError,
        setFormError,
        fields: ['phone', 'email'],
        byCode: LOGIN_TAKEN,
      });
    }
  });

  return { ...form, formError, onSubmit, password };
}
