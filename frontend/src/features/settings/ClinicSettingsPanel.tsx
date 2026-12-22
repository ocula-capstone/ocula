import { useQuery } from '@tanstack/react-query';
import { getSettings, type ClinicSettings } from '@/api/settings';
import { primaryButton } from '@/components/buttons';
import { ErrorState, Loading } from '@/components/EmptyState';
import { FormCheck, FormError, FormField, FormSelect } from '@/components/FormField';
import { Panel } from '@/components/Panel';
import { useSettingsForm } from '@/features/settings/forms';

// The clinic settings, kept under 'settings' (useSettingsForm writes the saved ones back there).
const useClinicSettings = () => useQuery({ queryKey: ['settings'], queryFn: getSettings });

// The clinic-wide settings, for the admin: when patients are due for a checkup and how far ahead
// the call list looks, the default low-stock level, whether a one-time password must be changed,
// and the doctors' travel time between the branches.
export function ClinicSettingsPanel() {
  const { data, error, refetch } = useClinicSettings();
  return (
    <Panel title="Clinic settings" className="lg:col-span-5">
      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : data ? (
        <SettingsForm settings={data} />
      ) : (
        <Loading className="px-2 py-3">Loading the settings…</Loading>
      )}
    </Panel>
  );
}

function SettingsForm({ settings }: { settings: ClinicSettings }) {
  const {
    register,
    watch,
    setValue,
    onSubmit,
    formError,
    formState: { errors, isSubmitting, isDirty },
  } = useSettingsForm(settings);
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4 px-2 py-2">
      <FormError message={formError} />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormSelect
          label="Checkup reminder after the last exam"
          error={errors.recallIntervalMonths?.message}
          {...register('recallIntervalMonths')}
        >
          <option value={6}>6 months</option>
          <option value={12}>12 months</option>
          <option value={24}>24 months</option>
        </FormSelect>
        <FormField
          label="Call list shows checkups due within (days)"
          type="number"
          inputMode="numeric"
          error={errors.recallWindowDays?.message}
          {...register('recallWindowDays')}
        />
        <FormField
          label="Low stock at (items with no reorder level of their own)"
          type="number"
          inputMode="numeric"
          error={errors.lowStockThreshold?.message}
          {...register('lowStockThreshold')}
        />
        <FormField
          label="Travel time between branches (minutes)"
          type="number"
          inputMode="numeric"
          error={errors.travelMinutes?.message}
          {...register('travelMinutes')}
        />
      </div>
      <FormCheck
        label="New staff accounts must change their one-time password"
        checked={watch('forcePasswordChange')}
        onChange={(on) => setValue('forcePasswordChange', on, { shouldDirty: true })}
      />
      <div className="flex justify-end">
        <button type="submit" disabled={isSubmitting || !isDirty} className={primaryButton}>
          {isSubmitting ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  );
}
