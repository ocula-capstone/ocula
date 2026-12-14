import { useState } from 'react';
import { errorMessage } from '@/api/client';
import { outlineButton, primaryButton } from '@/components/buttons';
import { FormCheck, FormError, FormField, FormSelect, FormTextArea } from '@/components/FormField';
import { ConfirmDialog, Modal, ModalFooter } from '@/components/Modal';
import {
  type DetailsFieldsProps,
  useEditDetailsForm,
  useGiveLoginForm,
  useNewPatientForm,
} from '@/features/patients/forms';
import { useResetPassword } from '@/features/patients/usePatientProfile';
import type { PatientDetails } from '@/types/clinic';

// The staff's patient windows: a new file, edit a file, give it a login, reset the login's
// password. Mount one only while it is open.

type DialogProps = { patient: PatientDetails; onClose: () => void };

export function EditDetailsDialog({ patient, onClose }: DialogProps) {
  const {
    register,
    onSubmit,
    formError,
    formState: { errors, isSubmitting },
  } = useEditDetailsForm(patient, onClose);
  return (
    <Modal title="Edit details" description={patient.code} onClose={onClose}>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <FormError message={formError} />
        <DetailsFields register={register} errors={errors} />
        <ModalFooter>
          <button type="button" onClick={onClose} className={outlineButton}>
            Cancel
          </button>
          <button type="submit" disabled={isSubmitting} className={primaryButton}>
            {isSubmitting ? 'Saving…' : 'Save'}
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

// A new patient file at the branch being worked in; `onCreated` gets its id and name.
export function NewPatientDialog({
  onCreated,
  onClose,
}: {
  onCreated: (id: string, name: string) => void;
  onClose: () => void;
}) {
  const {
    register,
    onSubmit,
    formError,
    consented,
    setConsented,
    formState: { errors, isSubmitting },
  } = useNewPatientForm(onCreated);
  return (
    <Modal title="New patient" description="Opens a patient file at this branch." onClose={onClose}>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <FormError message={formError} />
        <DetailsFields register={register} errors={errors} />
        <FormCheck
          label="Patient signed the Data Privacy form"
          checked={consented}
          onChange={setConsented}
        />
        <ModalFooter>
          <button type="button" onClick={onClose} className={outlineButton}>
            Cancel
          </button>
          <button type="submit" disabled={isSubmitting} className={primaryButton}>
            {isSubmitting ? 'Saving…' : 'Create patient'}
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

// The details boxes, the same in New patient and Edit details.
function DetailsFields({ register, errors }: DetailsFieldsProps) {
  return (
    <>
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
      <FormField label="Company" error={errors.companyName?.message} {...register('companyName')} />
      <FormTextArea label="Address" error={errors.address?.message} {...register('address')} />
      <FormTextArea label="Notes" error={errors.notes?.message} {...register('notes')} />
    </>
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
      <Modal title="Login created" onClose={onClose}>
        <TemporaryPassword patient={patient} password={password} onClose={onClose} />
      </Modal>
    );
  return (
    <Modal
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
        <ModalFooter>
          <button type="button" onClick={onClose} className={outlineButton}>
            Cancel
          </button>
          <button type="submit" disabled={isSubmitting} className={primaryButton}>
            {isSubmitting ? 'Creating…' : 'Create login'}
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

// Asks first: the new password signs the patient out everywhere.
export function ResetPasswordDialog({ patient, onClose }: DialogProps) {
  const reset = useResetPassword(patient.id);
  if (reset.data)
    return (
      <Modal title="Password reset" onClose={onClose}>
        <TemporaryPassword patient={patient} password={reset.data} onClose={onClose} />
      </Modal>
    );
  return (
    <ConfirmDialog
      title="Reset password?"
      description={`${patient.name} is signed out and gets a one-time password to sign in with.`}
      confirmLabel={reset.isPending ? 'Resetting…' : 'Reset password'}
      disabled={reset.isPending}
      onConfirm={() => reset.mutate()}
      onClose={onClose}
    >
      {reset.error && <FormError message={errorMessage(reset.error)} />}
    </ConfirmDialog>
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
      <ModalFooter>
        <button
          type="button"
          // No clipboard on plain http, and the browser may refuse: the password stays selectable.
          onClick={() =>
            void navigator.clipboard
              ?.writeText(password)
              .then(() => setCopied(true))
              .catch(() => {})
          }
          className={outlineButton}
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
        <button type="button" onClick={onClose} className={primaryButton}>
          Done
        </button>
      </ModalFooter>
    </>
  );
}
