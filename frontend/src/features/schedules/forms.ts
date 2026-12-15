import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { createSchedule, updateSchedule, type DoctorHours, type HoursInput } from '@/api/schedules';
import { SLOT_LENGTHS } from '@/features/schedules/format';
import { useHoursRefresh } from '@/features/schedules/useDoctorHours';
import { handleSubmitError } from '@/lib/formErrors';
import { showUndo } from '@/lib/undoToast';

// The Add hours / Edit hours form: its checks, with the server's rules and wording, and its submit.
// The window in DoctorHoursPage only lays it out.

const clock = (message: string) => z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, message);
const hoursSchema = z
  .object({
    optometristId: z.string().min(1, 'Choose the optometrist.'),
    branchId: z.string().min(1, 'Choose a branch.'),
    dayOfWeek: z.coerce.number().int().min(0).max(6),
    startTime: clock('Use a time like 09:00.'),
    endTime: clock('Use a time like 17:00.'),
    slotMinutes: z.coerce
      .number()
      .refine((n) => SLOT_LENGTHS.includes(n), 'Choose 15, 20, 30, 45 or 60 minutes.'),
  })
  .refine((h) => h.endTime > h.startTime, { path: ['endTime'], message: 'End after the start.' });
type HoursFormInput = z.input<typeof hoursSchema>;
const FIELDS: (keyof HoursFormInput)[] = [
  'optometristId',
  'branchId',
  'dayOfWeek',
  'startTime',
  'endTime',
  'slotMinutes',
];

// Saves new hours (POST /schedules) or changes (PATCH /schedules/:id), refreshes the hours and
// the free booking times, then `onSaved`. An overlap shows at the top of the form.
export function useHoursForm(editing: DoctorHours | undefined, onSaved: () => void) {
  const refresh = useHoursRefresh();
  const [formError, setFormError] = useState('');
  const form = useForm<HoursFormInput, unknown, HoursInput>({
    resolver: zodResolver(hoursSchema),
    mode: 'onTouched',
    defaultValues: {
      optometristId: editing?.optometrist.id ?? '',
      branchId: editing?.branch.id ?? '',
      dayOfWeek: editing?.dayOfWeek ?? 1,
      startTime: editing?.startTime ?? '09:00',
      endTime: editing?.endTime ?? '17:00',
      slotMinutes: editing?.slotMinutes ?? 30,
    },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError('');
    try {
      if (editing) await updateSchedule(editing.id, values);
      else await createSchedule(values);
      await refresh();
      showUndo(editing ? 'Hours saved' : 'Hours added');
      onSaved();
    } catch (err) {
      handleSubmitError(err, { setError: form.setError, setFormError, fields: FIELDS });
    }
  });

  return { ...form, formError, onSubmit };
}
