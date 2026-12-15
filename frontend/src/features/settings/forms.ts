import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { getSettings, updateSettings, type ClinicSettings } from '@/api/settings';
import { handleSubmitError } from '@/lib/formErrors';
import { showUndo } from '@/lib/undoToast';
import { useRefresh } from '@/lib/useRefresh';

// The clinic settings form (admin): its checks, with the server's limits and wording, and its
// submit. The panel in ClinicSettingsPanel only lays it out.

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
