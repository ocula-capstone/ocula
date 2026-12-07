import { useState, type ReactNode } from 'react';
import { errorMessage } from '@/api/client';
import { dangerButton, outlineButton, primaryButton } from '@/components/buttons';
import { FormError, FormField, FormSelect, FormTextArea } from '@/components/FormField';
import { Modal } from '@/components/Modal';
import { useEditDetailsForm, useGiveLoginForm } from '@/features/patients/forms';
import { useResetPassword } from '@/features/patients/usePatientProfile';
import type { PatientDetails } from '@/types/clinic';

// The patient record's windows for staff: edit the file, give it a login, reset the login's password.
// Mount one only while it is open.

type DialogProps = { patient: PatientDetails; onClose: () => void };

function Window({
  title,
  description,
  onClose,
  children,
}: {
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Modal open onOpenChange={(open) => !open && onClose()} title={title} description={description}>
      {children}
    </Modal>
  );
}

function Footer({ children }: { children: ReactNode }) {
  return <div className="mt-6 flex flex-wrap justify-end gap-2">{children}</div>;
}

export function EditDetailsDialog({ patient, onClose }: DialogProps) {
  const {
    register,
    onSubmit,
    formError,
    formState: { errors, isSubmitting },
  } = useEditDetailsForm(patient, onClose);
  return (
    <Window title="Edit details" description={patient.code} onClose={onClose}>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <FormError message={formError} />
        <FormField label="Full name" error={errors.fullName?.message} {...register('fullName')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label="Mobile number"
            type="tel"
            inputMode="tel"
            error={errors.phone?.message}
            {...register('phone')}
          />
          <FormField
            label="Birth date"
            type="date"
            error={errors.birthDate?.message}
            {...register('birthDate')}
          />
          <FormSelect label="Sex" error={errors.sex?.message} {...register('sex')}>
            <option value="">Not given</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
          </FormSelect>
          <FormField
            label="Occupation"
            error={errors.occupation?.message}
            {...register('occupation')}
          />
        </div>
        <FormField
          label="Company"
          error={errors.companyName?.message}
          {...register('companyName')}
        />
        <FormTextArea label="Address" error={errors.address?.message} {...register('address')} />
        <FormTextArea label="Notes" error={errors.notes?.message} {...register('notes')} />
        <Footer>
          <button type="button" onClick={onClose} className={outlineButton}>
            Cancel
          </button>
          <button type="submit" disabled={isSubmitting} className={primaryButton}>
            {isSubmitting ? 'Saving…' : 'Save'}
          </button>
        </Footer>
      </form>
    </Window>
  );
}

export function GiveLoginDialog({ patient, onClose }: DialogProps) {
  const {
    register,
    onSubmit,
    formError,
    password,
    formState: { errors, isSubmitting },
  } = useGiveLoginForm(patient);
  if (password)
    return (
      <Window title="Login created" onClose={onClose}>
        <TemporaryPassword patient={patient} password={password} onClose={onClose} />
      </Window>
    );
  return (
    <Window
      title="Give app login"
      description={`${patient.name} signs in with this mobile number and a one-time password.`}
      onClose={onClose}
    >
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <FormError message={formError} />
        <FormField
          label="Mobile number"
          type="tel"
          inputMode="tel"
          error={errors.phone?.message}
          {...register('phone')}
        />
        <FormField
          label="Email (optional)"
          type="email"
          error={errors.email?.message}
          {...register('email')}
        />
        <Footer>
          <button type="button" onClick={onClose} className={outlineButton}>
            Cancel
          </button>
          <button type="submit" disabled={isSubmitting} className={primaryButton}>
            {isSubmitting ? 'Creating…' : 'Create login'}
          </button>
        </Footer>
      </form>
    </Window>
  );
}

// Asks first: the new password signs the patient out everywhere.
export function ResetPasswordDialog({ patient, onClose }: DialogProps) {
  const reset = useResetPassword(patient.id);
  if (reset.data)
    return (
      <Window title="Password reset" onClose={onClose}>
        <TemporaryPassword patient={patient} password={reset.data} onClose={onClose} />
      </Window>
    );
  return (
    <Window
      title="Reset password?"
      description={`${patient.name} is signed out and gets a one-time password to sign in with.`}
      onClose={onClose}
    >
      {reset.error && <FormError message={errorMessage(reset.error)} />}
      <Footer>
        <button type="button" onClick={onClose} className={outlineButton}>
          Keep
        </button>
        <button
          type="button"
          disabled={reset.isPending}
          onClick={() => reset.mutate()}
          className={dangerButton}
        >
          {reset.isPending ? 'Resetting…' : 'Reset password'}
        </button>
      </Footer>
    </Window>
  );
}

// The one-time password to hand to the patient. The server never shows it again.
function TemporaryPassword({
  patient,
  password,
  onClose,
}: {
  patient: PatientDetails;
  password: string;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <p className="text-sm text-subtle">
        Give this one-time password to {patient.name}. It is shown only once, and they must change
        it when they first sign in.
      </p>
      <p className="mt-4 rounded-xl bg-page p-4 text-center font-mono text-2xl font-bold tracking-wider text-ink select-all">
        {password}
      </p>
      <Footer>
        <button
          type="button"
          onClick={() => void navigator.clipboard.writeText(password).then(() => setCopied(true))}
          className={outlineButton}
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
        <button type="button" onClick={onClose} className={primaryButton}>
          Done
        </button>
      </Footer>
    </>
  );
}
