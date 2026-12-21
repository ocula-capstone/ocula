import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { getMyDetails, updateMyDetails, type MyDetails } from '@/api/patients';
import { getSettings, updateSettings, type ClinicSettings } from '@/api/settings';
import { handleSubmitError } from '@/lib/formErrors';
import { showUndo } from '@/lib/undoToast';
import { useRefresh } from '@/lib/useRefresh';

// The settings forms: the clinic settings (admin; laid out in ClinicSettingsPanel) and a patient's
// own details, each with the server's limits and its submit.

// The clinic settings, kept under 'settings' (the form below writes the saved ones back there).
export const useClinicSettings = () => useQuery({ queryKey: ['settings'], queryFn: getSettings });

// A whole number typed in a box, within the server's range.
const whole = (min: number, max: number) =>
  z.coerce
    .number({ error: 'Enter a whole number.' })
    .int('Enter a whole number.')
    .min(min, `Use ${min} to ${max}.`)
    .max(max, `Use ${min} to ${max}.`);

const settingsSchema = z.object({
  recallIntervalMonths: z.coerce
    .number()
    .refine((n) => [6, 12, 24].includes(n), 'Choose 6, 12 or 24 months.'),
  recallWindowDays: whole(1, 90),
  lowStockThreshold: whole(0, 100),
  forcePasswordChange: z.boolean(),
  travelMinutes: whole(0, 180),
});
type SettingsInput = z.input<typeof settingsSchema>;
const FIELDS = Object.keys(settingsSchema.shape) as (keyof SettingsInput)[];

// Saves the settings (PATCH /settings) and refreshes them everywhere, with what the server works out
// from them: open slots (travel time), stock counts (low stock) and recall lists (call window).
export function useSettingsForm(settings: ClinicSettings) {
  const queryClient = useQueryClient();
  const refresh = useRefresh('slots', 'appointments', 'inventory', 'recalls');
  const [formError, setFormError] = useState('');
  const form = useForm<SettingsInput, unknown, ClinicSettings>({
    resolver: zodResolver(settingsSchema),
    mode: 'onTouched',
    defaultValues: settings,
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError('');
    try {
      const saved = await updateSettings(values);
      queryClient.setQueryData(['settings'], saved);
      void refresh();
      form.reset(saved);
      showUndo('Clinic settings saved');
    } catch (err) {
      handleSubmitError(err, { setError: form.setError, setFormError, fields: FIELDS });
    }
  });

  return { ...form, formError, onSubmit };
}

// The signed-in patient's own details, under 'patients' so a change to their file refreshes them.
export const useMyDetails = () => useQuery({ queryKey: ['patients', 'me'], queryFn: getMyDetails });

// Trimmed and empty-to-null, as the server does, within its length limit.
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use ${max} characters or fewer.`)
    .transform((v) => v || null);

const myDetailsSchema = z.object({ address: optionalText(300), occupation: optionalText(120) });
type MyDetailsInput = z.input<typeof myDetailsSchema>;
const toInput = (d: MyDetails): MyDetailsInput => ({
  address: d.address ?? '',
  occupation: d.occupation ?? '',
});

// Saves a patient's address and occupation (PATCH /me/patient).
export function useMyDetailsForm(details: MyDetails) {
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState('');
  const form = useForm<MyDetailsInput, unknown, MyDetails>({
    resolver: zodResolver(myDetailsSchema),
    mode: 'onTouched',
    defaultValues: toInput(details),
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError('');
    try {
      const saved = await updateMyDetails(values);
      queryClient.setQueryData(['patients', 'me'], saved);
      form.reset(toInput(saved));
      showUndo('Your details were saved');
    } catch (err) {
      handleSubmitError(err, {
        setError: form.setError,
        setFormError,
        fields: ['address', 'occupation'],
      });
    }
  });

  return { ...form, formError, onSubmit };
}
