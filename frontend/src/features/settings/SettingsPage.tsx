import { Link } from 'react-router';
import { ROLE_LABEL } from '@/app/nav';
import type { MyDetails } from '@/api/patients';
import { outlineButton, primaryButton } from '@/components/buttons';
import { FormError, FormField, FormCheck, FormSelect } from '@/components/FormField';
import { PageHeader } from '@/components/PageHeader';
import { Panel, PanelData, ErrorState, Loading } from '@/components/Panel';
import { changePasswordPath, useAuth } from '@/features/auth/authContext';
import { useBranch } from '@/features/branches/branchContext';
import { useMyPatient } from '@/features/patients/usePatientList';
import { useMyDetailsForm, useSettingsForm } from '@/features/settings/forms';
import { formatPhone } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useQuery } from '@tanstack/react-query';
import { getSettings, type ClinicSettings } from '@/api/settings';

// Who you are and your password; a patient's own details; the admin's clinic settings.
export function SettingsPage() {
  const { user } = useAuth();
  const { branches } = useBranch();
  if (!user) return null;

  const rows: [string, string][] = [
    ['Full name', user.fullName],
    ['Phone', user.phone ? formatPhone(user.phone) : 'Not set'],
    ['Email', user.email ?? 'Not set'],
    ['Role', ROLE_LABEL[user.role]],
  ];
  if (user.role !== 'patient') {
    rows.push(['Branches', branches.map((b) => b.name).join(', ') || 'None yet']);
  }

  return (
    <>
      <PageHeader title="Settings" description="Your account and preferences" />
      <div className="grid items-start gap-4 lg:grid-cols-5">
        <Panel title="Profile" className="lg:col-span-3">
          <dl className="divide-y divide-line">
            {rows.map(([label, value]) => (
              <div
                key={label}
                className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3"
              >
                <dt className="text-sm text-subtle">{label}</dt>
                <dd className="text-sm font-medium break-all text-ink">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-sm text-subtle">
            To change your name, phone number or email, ask the clinic admin.
          </p>
        </Panel>
        <Panel title="Password" className="lg:col-span-2">
          <p className="text-sm text-subtle">
            Choose a new password. You stay signed in on this device.
          </p>
          <Link
            to={changePasswordPath(user.role)}
            className={cn(outlineButton, 'mt-3 w-full sm:w-auto')}
          >
            Change password
          </Link>
        </Panel>
        {/* After Password, so Password sits beside Profile (3 + 2 of the 5 columns). */}
        {user.role === 'patient' && <MyDetailsPanel />}
        {user.role === 'admin' && <ClinicSettingsPanel />}
      </div>
    </>
  );
}

// A patient's own address and occupation, saved to their file.
function MyDetailsPanel() {
  const { patient, ...load } = useMyPatient();
  return (
    <Panel title="Your details" className="lg:col-span-3">
      <PanelData {...load}>{patient && <MyDetailsForm details={patient} />}</PanelData>
    </Panel>
  );
}

function MyDetailsForm({ details }: { details: MyDetails }) {
  const {
    register,
    onSubmit,
    formError,
    formState: { errors, isSubmitting, isDirty },
  } = useMyDetailsForm(details);
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4 px-2 py-2">
      <FormError message={formError} />
      <FormField
        label="Address"
        autoComplete="street-address"
        error={errors.address?.message}
        {...register('address')}
      />
      <FormField
        label="Occupation"
        autoComplete="organization-title"
        error={errors.occupation?.message}
        {...register('occupation')}
      />
      <div className="flex justify-end">
        <button type="submit" disabled={isSubmitting || !isDirty} className={primaryButton}>
          {isSubmitting ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  );
}

// The clinic settings, kept under 'settings' (useSettingsForm writes the saved ones back there).
const useClinicSettings = () => useQuery({ queryKey: ['settings'], queryFn: getSettings });

// The clinic-wide settings, for the admin: when patients are due for a checkup and how far ahead
// the call list looks, the default low-stock level, whether a one-time password must be changed,
// and the doctors' travel time between the branches.
function ClinicSettingsPanel() {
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
