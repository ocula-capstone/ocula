import { useState } from 'react';
import { outlineButton, primaryButton } from '@/components/buttons';
import { FormField, FormSelect } from '@/components/FormField';
import { Modal, ModalFooter } from '@/components/Modal';
import { OptionMenu } from '@/components/OptionMenu';
import { PHOTO_TYPES, type Readings } from '@/api/exams';
import {
  boxErrors,
  examError,
  useAddOutsidePrescription,
  useFinishExam,
  useSlipPhoto,
  useStartExam,
} from '@/features/exams/useExams';
import { ReadingFields } from '@/features/exams/ReadingFields';
import { photoProblem, toSaved } from '@/features/exams/rules';
import { useBranch } from '@/features/branches/branchContext';
import { cn } from '@/lib/utils';
import type { Appointment, Scan } from '@/types/clinic';

// The reading forms: starting an exam with the machine readings, its final prescription, and a
// prescription brought from another clinic.

export type Doctor = { id: string; name: string };
const EMPTY: Readings = { od: ['', '', ''], os: ['', '', ''], add: ['', ''], pd: '' };

// "Prescribed by" or "Doctor": who is responsible, from the doctors seen today.
function DoctorMenu({
  label,
  doctors,
  value,
  onChange,
}: {
  label: string;
  doctors: Doctor[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-semibold text-ink">{label}</span>
      <OptionMenu
        bare
        label={label}
        summary={doctors.find((d) => d.id === value)?.name ?? 'Choose a doctor'}
        options={doctors.map((d) => ({ value: d.id, label: d.name }))}
        selected={[value]}
        onChange={([id]) => onChange(id)}
      />
    </div>
  );
}

// What a form shows when the server refuses: each refused number's reason under its box, and a line
// above the buttons (pointing at the boxes, or the server's reason for anything else).
function useRefusal() {
  const [error, setError] = useState('');
  const [boxes, setBoxes] = useState<Record<string, string>>({});
  const refused = (e: unknown) => {
    const fields = boxErrors(e);
    setBoxes(fields);
    setError(Object.keys(fields).length ? 'Check the boxes marked in red.' : examError(e));
  };
  return { error, setError, boxes, refused };
}

// The buttons under a form, and the server's reason when it refused.
function FormFooter({
  error,
  label,
  disabled,
  onCancel,
  onSave,
}: {
  error: string;
  label: string;
  disabled: boolean;
  onCancel: () => void;
  onSave: () => void;
}) {
  return (
    <>
      {error && (
        <p role="alert" className="mt-4 text-sm font-medium text-danger-ink">
          {error}
        </p>
      )}
      <ModalFooter>
        <button type="button" onClick={onCancel} className={outlineButton}>
          Cancel
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={onSave}
          className={cn(primaryButton, 'disabled:pointer-events-none disabled:opacity-50')}
        >
          {label}
        </button>
      </ModalFooter>
    </>
  );
}

// A new exam for a checked-in visit: the readings from the machine slip, typed in, and the doctor
// responsible (the visit's own to begin with). `picked` opens it on one visit, its doctor being the
// visit's when listed, else the first listed (a doctor covering a colleague's patient). Mount it
// only while open.
export function StartExamModal({
  waiting,
  doctors,
  picked,
  onClose,
}: {
  waiting: Appointment[];
  doctors: Doctor[];
  picked?: Appointment;
  onClose: () => void;
}) {
  const { current } = useBranch();
  const [visitId, setVisitId] = useState(picked?.id ?? '');
  const [doctorId, setDoctorId] = useState(
    picked ? ((doctors.find((d) => d.id === picked.doctorId) ?? doctors[0])?.id ?? '') : '',
  );
  const [readings, setReadings] = useState<Readings>(EMPTY);
  const [photo, setPhoto] = useState<File | null>(null);
  const { error, setError, boxes, refused } = useRefusal();
  const start = useStartExam();
  const visit = waiting.find((v) => v.id === visitId);
  const { od, os, add, pd } = readings;
  const hasReading = Boolean(photo) || [...od, ...os, ...add, pd].some((x) => x.trim() !== '');
  return (
    <Modal
      onClose={onClose}
      title="Start exam"
      description="Take a photo of the machine slip and type its numbers. Leave a box empty if it was not measured."
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <span className="text-sm font-semibold text-ink">Checked-in patient</span>
          <OptionMenu
            bare
            label="Checked-in patient"
            summary={
              visit
                ? `${visit.patient}, ${visit.time}`
                : waiting.length === 0
                  ? 'No one is checked in'
                  : 'Choose a patient'
            }
            options={waiting.map((v) => ({ value: v.id, label: `${v.patient}, ${v.time}` }))}
            selected={[visitId]}
            onChange={([id]) => {
              setVisitId(id);
              setDoctorId(waiting.find((v) => v.id === id)?.doctorId ?? '');
            }}
          />
        </div>
        <DoctorMenu label="Doctor" doctors={doctors} value={doctorId} onChange={setDoctorId} />
        <ReadingFields value={readings} errors={boxes} onChange={setReadings} />
        <label className="flex flex-col gap-2 text-sm font-semibold text-ink">
          Slip photo (optional)
          {/* capture opens the camera on a phone; a computer picks a file. */}
          <input
            type="file"
            accept={PHOTO_TYPES.join(',')}
            capture="environment"
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              const problem = file && photoProblem(file);
              setError(problem ?? '');
              setPhoto(problem ? null : file);
            }}
            className="text-sm font-normal text-subtle file:mr-3 file:h-11 file:rounded-xl file:border file:border-field-border file:bg-surface file:px-4 file:text-sm file:font-semibold file:text-ink"
          />
        </label>
      </div>
      <FormFooter
        error={error}
        label="Start exam"
        disabled={!visit?.patientId || !doctorId || !hasReading || !current || start.isPending}
        onCancel={onClose}
        onSave={() => {
          if (!visit?.patientId || !current) return;
          start.mutate(
            {
              patient: visit.patient,
              patientId: visit.patientId,
              branchId: current.id,
              appointmentId: visit.id,
              optometristId: doctorId,
              readings: toSaved(readings),
              photo,
            },
            { onSuccess: onClose, onError: refused },
          );
        }}
      />
    </Modal>
  );
}

// The final prescription starts as a copy of the exam's readings; staff change only what the doctor
// changed, pick who prescribed it (the exam's doctor to begin with), and save. Mount it only while
// open.
export function FinalPrescriptionModal({
  scan,
  doctors,
  onClose,
}: {
  scan: Scan;
  doctors: Doctor[];
  onClose: () => void;
}) {
  // The exam's own numbers, which the final boxes start from and are compared with.
  const exam: Readings = {
    od: scan.od,
    os: scan.os,
    add: scan.add ?? ['', ''],
    pd: scan.pd ?? '',
  };
  const [readings, setReadings] = useState<Readings>(exam);
  const [doctorId, setDoctorId] = useState(scan.doctorId ?? '');
  const { error, boxes, refused } = useRefusal();
  const finish = useFinishExam();
  const photoUrl = useSlipPhoto(scan);
  return (
    <Modal onClose={onClose} title="Final prescription" description={scan.patient}>
      {scan.hasPhoto && (
        <div className="mb-5 overflow-hidden rounded-xl border border-line bg-page">
          {photoUrl ? (
            <img src={photoUrl} alt={`Machine slip for ${scan.patient}`} className="w-full" />
          ) : (
            <p className="p-4 text-sm text-subtle">Loading the slip photo…</p>
          )}
        </div>
      )}
      <div className="flex flex-col gap-5">
        <ReadingFields value={readings} machine={exam} errors={boxes} onChange={setReadings} />
        <DoctorMenu
          label="Prescribed by"
          doctors={doctors}
          value={doctorId}
          onChange={setDoctorId}
        />
      </div>
      <FormFooter
        error={error}
        label="Save final prescription"
        disabled={!doctorId || finish.isPending}
        onCancel={onClose}
        onSave={() =>
          finish.mutate(
            { scan, readings: toSaved(readings), doctorId },
            { onSuccess: onClose, onError: refused },
          )
        }
      />
    </Modal>
  );
}

// A prescription the patient brought from another clinic, typed from the paper: the numbers, glasses
// or contact lenses, and its expiry when written on it. Mount it only while open.
export function OutsidePrescriptionModal({
  patientId,
  patient,
  onClose,
}: {
  patientId: string;
  patient: string;
  onClose: () => void;
}) {
  const [readings, setReadings] = useState<Readings>(EMPTY);
  const [kind, setKind] = useState('spectacles');
  const [expiresOn, setExpiresOn] = useState('');
  const { error, boxes, refused } = useRefusal();
  const add = useAddOutsidePrescription();
  const { od, os, add: adds, pd } = readings;
  const hasReading = [...od, ...os, ...adds, pd].some((x) => x.trim() !== '');
  return (
    <Modal onClose={onClose} title="Add outside prescription" description={patient}>
      <div className="flex flex-col gap-5">
        <ReadingFields value={readings} errors={boxes} onChange={setReadings} />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormSelect
            label="For"
            name="outside-kind"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            <option value="spectacles">Glasses</option>
            <option value="contact_lens">Contact lenses</option>
          </FormSelect>
          <FormField
            label="Expires (optional)"
            name="outside-expires"
            type="date"
            value={expiresOn}
            error={boxes.expiresAt}
            onChange={(e) => setExpiresOn(e.target.value)}
          />
        </div>
      </div>
      <FormFooter
        error={error}
        label="Add prescription"
        disabled={!hasReading || add.isPending}
        onCancel={onClose}
        onSave={() =>
          add.mutate(
            {
              patientId,
              contactLens: kind === 'contact_lens',
              expiresOn,
              readings: toSaved(readings),
            },
            { onSuccess: onClose, onError: refused },
          )
        }
      />
    </Modal>
  );
}
