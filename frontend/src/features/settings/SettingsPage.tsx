import { Link } from 'react-router';
import { ROLE_LABEL } from '@/app/nav';
import type { MyDetails } from '@/api/patients';
import { outlineButton, primaryButton } from '@/components/buttons';
import { FormError, FormField } from '@/components/FormField';
import { PageHeader } from '@/components/PageHeader';
import { Panel, PanelData } from '@/components/Panel';
import { changePasswordPath, useAuth } from '@/features/auth/authContext';
import { useBranch } from '@/features/branches/branchContext';
import { ClinicSettingsPanel } from '@/features/settings/ClinicSettingsPanel';
import { useMyPatient } from '@/features/patients/usePatientProfile';
import { useMyDetailsForm } from '@/features/settings/forms';
import { formatPhone } from '@/lib/format';
import { cn } from '@/lib/utils';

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
        {user.role === 'patient' && <MyDetailsPanel />}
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
