import { useState } from 'react';
import { ApiError, errorMessage } from '@/api/client';
import type { JobOrderFields } from '@/api/orders';
import { primaryButton } from '@/components/buttons';
import { FormError, FormField, FormTextArea } from '@/components/FormField';
import { Modal, ModalFooter } from '@/components/Modal';
import { useSaveJob } from '@/features/orders/useJobOrders';
import { formatPeso } from '@/lib/money';
import type { JobOrder } from '@/types/clinic';

// One job order: where it is made and the notes for the lab (the lens options New order wrote).
// Editable until the glasses are picked up. Mount it only while open.
export function JobOrderModal({ job, onClose }: { job: JobOrder; onClose: () => void }) {
  const [fields, setFields] = useState<JobOrderFields>({
    lab: job.lab ?? '',
    notes: job.notes ?? '',
  });
  const [problem, setProblem] = useState<unknown>(null);
  const save = useSaveJob();
  const errors = problem instanceof ApiError ? (problem.fields ?? {}) : {};
  const open = job.stage !== 'Picked up' && job.stage !== 'Cancelled';
  const set = (key: keyof JobOrderFields) => (value: string) =>
    setFields((f) => ({ ...f, [key]: value }));

  return (
    <Modal
      title={job.item}
      description={[
        job.patient,
        job.stage,
        job.balance ? `${formatPeso(job.balance)} to pay` : 'Paid',
      ].join(' · ')}
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          setProblem(null);
          save.mutate({ job, fields }, { onSuccess: onClose, onError: setProblem });
        }}
      >
        <FormError message={problem ? errorMessage(problem) : ''} />
        <fieldset disabled={!open} className="flex flex-col gap-4">
          <FormField
            label="Lab (optional)"
            name="job-lab"
            value={fields.lab}
            error={errors.lab}
            onChange={(e) => set('lab')(e.target.value)}
          />
          <FormTextArea
            label="Notes for the lab"
            name="job-notes"
            value={fields.notes}
            error={errors.notes}
            onChange={(e) => set('notes')(e.target.value)}
          />
        </fieldset>
        {open && (
          <ModalFooter>
            <button type="submit" disabled={save.isPending} className={primaryButton}>
              {save.isPending ? 'Saving…' : 'Save'}
            </button>
          </ModalFooter>
        )}
      </form>
    </Modal>
  );
}
