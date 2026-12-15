import { Camera } from 'lucide-react';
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
  slipError,
  useFinishExam,
  useReadSlip,
  useSlipPhoto,
  useStartExam,
} from '@/features/exams/useExams';
import { ReadingFields } from '@/features/exams/ReadingFields';
import { fillFromSlip, photoProblem, readingsOf, slipMarks, toSaved } from '@/features/exams/rules';
import { useBranch } from '@/features/branches/branchContext';
import { cn } from '@/lib/utils';
import type { Appointment, Scan } from '@/types/clinic';

// The reading forms: starting an exam with the machine readings, its final prescription, and a
// prescription brought from another clinic.

export type Doctor = { id: string; name: string };
const EMPTY: Readings = { od: ['', '', ''], os: ['', '', ''], add: ['', ''], pd: '' };
// At least one box has something typed.
const typed = ({ od, os, add, pd }: Readings) =>
  [...od, ...os, ...add, pd].some((x) => x.trim() !== '');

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
        <button type="button" disabled={disabled} onClick={onSave} className={primaryButton}>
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
  const hasReading = Boolean(photo) || typed(readings);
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
        <div className="flex flex-col gap-2">
          <span className="text-sm font-semibold text-ink">Slip photo (optional)</span>
          {/* Our own button: the browser's file box says "Choose file" even when it opens the
              camera. capture opens the back camera on a phone; a computer picks a file. */}
          <label className={cn(outlineButton, 'w-full cursor-pointer sm:w-auto sm:self-start')}>
            <Camera aria-hidden className="size-4" />
            {photo ? 'Retake photo' : 'Take photo'}
            <input
              type="file"
              aria-label="Slip photo (optional)"
              accept={PHOTO_TYPES.join(',')}
              capture="environment"
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                const problem = file && photoProblem(file);
                setError(problem ?? '');
                setPhoto(problem ? null : file);
              }}
              className="sr-only"
            />
          </label>
          {photo && <p className="text-[13px] text-subtle">Photo ready to attach.</p>}
        </div>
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
// changed, pick who prescribed it (the exam's doctor to begin with), and save. With a slip photo,
// Read the slip fills the empty boxes from it, each marked "From slip" to check against the photo.
// Mount it only while open.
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
  const [exam, setExam] = useState<Readings>(() => readingsOf(scan));
  const [readings, setReadings] = useState<Readings>(exam);
  const [filled, setFilled] = useState<string[] | null>(null);
  const read = useReadSlip();
  const marks = filled && slipMarks(readings, exam, filled);
  // How many boxes took the slip's numbers, counted once when a reading lands, so the note stays
  // true while staff go on editing.
  const [landed, setLanded] = useState<number | null>(null);
  const [counted, setCounted] = useState(filled);
  if (filled !== counted) {
    setCounted(filled);
    setLanded(marks ? marks.length : null);
  }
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
          <div className="flex flex-wrap items-center gap-3 border-t border-line bg-surface p-3">
            <button
              type="button"
              disabled={read.isPending}
              onClick={() =>
                read.mutate(scan.id, {
                  onSuccess: (res) => {
                    const next = readingsOf(res.scan);
                    // From the boxes as they are now: a number typed while it read stays.
                    setReadings((boxes) => fillFromSlip(boxes, next, res.filled));
                    setExam(next);
                    setFilled(res.filled);
                  },
                })
              }
              className={outlineButton}
            >
              {read.isPending ? 'Reading the slip…' : 'Read the slip'}
            </button>
            <p role="status" className="text-[13px] text-subtle">
              {read.isPending
                ? 'This takes a few seconds.'
                : read.error
                  ? ''
                  : landed === 0
                    ? 'Nothing new to fill: the boxes the slip shows already have numbers.'
                    : landed
                      ? 'Check the boxes marked "From slip" against the photo.'
                      : 'Fills the empty boxes from the photo.'}
            </p>
            {read.error && (
              <p role="alert" className="w-full text-[13px] font-medium text-danger-ink">
                {slipError(read.error)}
              </p>
            )}
          </div>
        </div>
      )}
      <div className="flex flex-col gap-5">
        <ReadingFields
          value={readings}
          machine={exam}
          errors={boxes}
          filled={marks ?? []}
          onChange={setReadings}
        />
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

// A prescription the patient brought from another clinic, typed from the paper: the numbers,
// glasses or contact lenses, and its expiry when written on it. Mount it only while open.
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
  const [type, setType] = useState<'spectacles' | 'contact_lens'>('spectacles');
  const [expiresOn, setExpiresOn] = useState('');
  const { error, boxes, refused } = useRefusal();
  const add = useAddOutsidePrescription();
  return (
    <Modal onClose={onClose} title="Add outside prescription" description={patient}>
      <div className="flex flex-col gap-5">
        <ReadingFields value={readings} errors={boxes} onChange={setReadings} />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormSelect
            label="For"
            name="outside-kind"
            value={type}
            onChange={(e) => setType(e.target.value as typeof type)}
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
        disabled={!typed(readings) || add.isPending}
        onCancel={onClose}
        onSave={() =>
          add.mutate(
            {
              patientId,
              type,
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
