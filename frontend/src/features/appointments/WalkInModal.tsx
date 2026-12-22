import { useState } from 'react';
import { outlineButton, primaryButton, textLink } from '@/components/buttons';
import { FormError, FormSelect } from '@/components/FormField';
import { Modal, ModalFooter } from '@/components/Modal';
import { errorMessage } from '@/api/client';
import { SERVICES } from '@/features/appointments/booking';
import { PatientPicker, type PatientChoice } from '@/features/patients/PatientPicker';
import { useSlotTimes, useWalkIn } from '@/features/appointments/useAppointments';
import { useBranch } from '@/features/branches/branchContext';
import { NewPatientDialog } from '@/features/patients/PatientDialogs';
import { manilaToday } from '@/lib/dates';
import { cn } from '@/lib/utils';

// Add walk-in (staff): someone at the desk now. Pick them (or open a new file for them), say what
// they came for and, if wanted, the doctor working today; saving books the visit for now and checks
// them in (Waiting in today's queue).
export function WalkInModal({ onClose }: { onClose: () => void }) {
  const { current } = useBranch();
  const [patient, setPatient] = useState<PatientChoice | null>(null);
  const [service, setService] = useState(SERVICES[0]);
  const [doctorId, setDoctorId] = useState('');
  const [adding, setAdding] = useState(false);
  const [problem, setProblem] = useState('');
  const { doctors } = useSlotTimes(current?.id, manilaToday(), null, '');
  const walkIn = useWalkIn();

  const save = async () => {
    if (!patient?.id || !current) return setProblem('Choose the patient, or add a new one.');
    setProblem('');
    try {
      await walkIn.mutateAsync({
        patientId: patient.id,
        branchId: current.id,
        reason: service,
        ...(doctorId && { optometristId: doctorId }),
      });
      onClose();
    } catch (e) {
      setProblem(errorMessage(e));
    }
  };

  return (
    <Modal title="Add walk-in" description="Someone at the desk now." onClose={onClose}>
      <div className="space-y-4">
        <FormError message={problem} />
        <div>
          <PatientPicker value={patient} onChange={setPatient} />
          {!patient && (
            <button type="button" onClick={() => setAdding(true)} className={cn(textLink, 'mt-2')}>
              Not on file? Add a new patient
            </button>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormSelect
            label="Reason"
            name="walk-in-reason"
            value={service}
            onChange={(e) => setService(e.target.value)}
          >
            {SERVICES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </FormSelect>
          <FormSelect
            label="Doctor"
            name="walk-in-doctor"
            value={doctorId}
            onChange={(e) => setDoctorId(e.target.value)}
          >
            <option value="">Any doctor</option>
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </FormSelect>
        </div>
        <ModalFooter>
          <button type="button" onClick={onClose} className={outlineButton}>
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={walkIn.isPending}
            className={primaryButton}
          >
            {walkIn.isPending ? 'Checking in…' : 'Check in'}
          </button>
        </ModalFooter>
      </div>
      {adding && (
        <NewPatientDialog
          onCreated={(id, name) => {
            setPatient({ id, name });
            setAdding(false);
          }}
          onClose={() => setAdding(false)}
        />
      )}
    </Modal>
  );
}
