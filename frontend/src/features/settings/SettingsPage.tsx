import { useState } from 'react';
import { Link } from 'react-router';
import { ROLE_LABEL } from '@/app/nav';
import type { MyDetails } from '@/api/patients';
import { outlineButton, primaryButton } from '@/components/buttons';
import { ErrorState } from '@/components/EmptyState';
import { FormError, FormField } from '@/components/FormField';
import { PageHeader } from '@/components/PageHeader';
import { Panel, PanelEmpty } from '@/components/Panel';
import { changePasswordPath, useAuth } from '@/features/auth/authContext';
import { useBranch } from '@/features/branches/branchContext';
import { ClinicSettingsPanel } from '@/features/settings/ClinicSettingsPanel';
import { useMyPatient } from '@/features/patients/usePatientProfile';
import { useMyDetailsForm } from '@/features/settings/forms';
import { cn } from '@/lib/utils';
import type { Role } from '@/types/auth';

const ALERTS: Record<Role, { id: string; label: string; hint: string }[]> = {
  staff: [
    { id: 'recall', label: 'Recall alerts', hint: 'When a recall becomes overdue.' },
    { id: 'stock', label: 'Low stock alerts', hint: 'When an item drops to its minimum.' },
    { id: 'job', label: 'Job order ready', hint: 'When glasses come back from the lab.' },
  ],
  optometrist: [
    {
      id: 'schedule',
      label: 'Schedule changes',
      hint: 'When a visit is booked, moved or cancelled.',
    },
    { id: 'scan', label: 'Scans to review', hint: 'When an auto-refractor scan needs your check.' },
  ],
  admin: [{ id: 'stock', label: 'Low stock alerts', hint: 'When an item drops to its minimum.' }],
  patient: [
    { id: 'appointment', label: 'Appointment reminders', hint: 'The day before your visit.' },
    { id: 'follow-up', label: 'Follow-up reminders', hint: 'When it is time to come back.' },
  ],
};

// Who you are, your password, and what we notify you about; for a patient, their own details; for
// the admin, the clinic settings.
export function SettingsPage() {
  const { user } = useAuth();
  const { branches } = useBranch();
  // shortcut: kept for this visit only; saved once the notification-settings API exists.
  const [mutedAlerts, setMutedAlerts] = useState<string[]>([]);
  if (!user) return null;

  const rows: [string, string][] = [
    ['Full name', user.fullName],
    ['Phone', user.phone ?? 'Not set'],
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
        <div className="space-y-4 lg:col-span-2">
          <Panel title="Password">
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
          <Panel title="Notifications">
            <ul className="divide-y divide-line">
              {ALERTS[user.role].map((alert) => (
                <li key={alert.id}>
                  <label className="flex min-h-11 cursor-pointer items-start gap-3 py-3">
                    <input
                      type="checkbox"
                      checked={!mutedAlerts.includes(alert.id)}
                      onChange={(e) =>
                        setMutedAlerts(
                          e.target.checked
                            ? mutedAlerts.filter((id) => id !== alert.id)
                            : [...mutedAlerts, alert.id],
                        )
                      }
                      className="mt-0.5 size-5 shrink-0 accent-brand"
                    />
                    <span>
                      <span className="block text-sm font-medium text-ink">{alert.label}</span>
                      <span className="block text-[13px] text-subtle">{alert.hint}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
        {user.role === 'admin' && <ClinicSettingsPanel />}
      </div>
    </>
  );
}

// A patient's own address and occupation, saved to their file.
function MyDetailsPanel() {
  const { data, error, refetch } = useMyPatient();
  return (
    <Panel title="Your details" className="lg:col-span-3">
      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : data ? (
        <MyDetailsForm details={data} />
      ) : (
        <PanelEmpty>Loading your details…</PanelEmpty>
      )}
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
