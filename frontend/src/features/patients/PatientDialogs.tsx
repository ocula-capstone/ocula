import { errorMessage } from '@/api/client';
import { outlineButton, primaryButton } from '@/components/buttons';
import { FormError, FormField, FormSelect, FormTextArea } from '@/components/FormField';
import { ConfirmDialog, Modal, ModalFooter } from '@/components/Modal';
import { TemporaryPassword } from '@/components/TemporaryPassword';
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
// `company`: opened from Field work, where the company is already picked, so it is not asked.
export function NewPatientDialog({
  company,
  onCreated,
  onClose,
}: {
  company?: string;
  onCreated: (id: string, name: string) => void;
  onClose: () => void;
}) {
  const {
    register,
    onSubmit,
    formError,
    formState: { errors, isSubmitting },
  } = useNewPatientForm(onCreated, company);
  return (
    <Modal
      title="New patient"
      description={
        company
          ? `Opens a patient file at this branch, at ${company}.`
          : 'Opens a patient file at this branch.'
      }
      onClose={onClose}
    >
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <FormError message={formError} />
        <DetailsFields register={register} errors={errors} hideCompany={Boolean(company)} />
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
function DetailsFields({
  register,
  errors,
  hideCompany,
}: DetailsFieldsProps & { hideCompany?: boolean }) {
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
      {!hideCompany && (
        <FormField
          label="Company"
          error={errors.companyName?.message}
          {...register('companyName')}
        />
      )}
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
        <TemporaryPassword name={patient.name} password={password} onClose={onClose} />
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
        <TemporaryPassword name={patient.name} password={reset.data} onClose={onClose} />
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
