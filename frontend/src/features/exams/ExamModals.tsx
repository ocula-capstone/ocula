import { Camera } from 'lucide-react';
import { useState } from 'react';
import { outlineButton, primaryButton } from '@/components/buttons';
import { Loading } from '@/components/EmptyState';
import { FormField, FormSelect } from '@/components/FormField';
import { Modal, ModalFooter } from '@/components/Modal';
import { OptionMenu } from '@/components/OptionMenu';
import { PHOTO_TYPES, type Readings } from '@/api/exams';
import {
  boxErrors,
  examError,
  useAddOutsidePrescription,
  slipError,
  useAttachPhoto,
  useFinishExam,
  useReadSlip,
  useSaveReadings,
  useSlipPhoto,
  useStartExam,
} from '@/features/exams/useExams';
import { ReadingFields } from '@/features/exams/ReadingFields';
import { fillFromSlip, photoProblem, readingsOf, slipMarks, toSaved } from '@/features/exams/rules';
import { useBranch } from '@/features/branches/branchContext';
import { cn } from '@/lib/utils';
import type { Appointment, Scan } from '@/types/clinic';

// The reading forms: starting an exam and taking its readings, its final prescription, and a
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

// The numbers of a draft exam and its slip reading: the exam's own numbers (to compare with), the
// boxes as typed, and the boxes the slip filled ("From slip"), with the note under the photo.
// `idleNote` is the note before any reading.
function useSlipBoxes(scan: Scan, idleNote: string) {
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
  const readSlip = () =>
    read.mutate(scan.id, {
      onSuccess: (res) => {
        const next = readingsOf(res.scan);
        // From the boxes as they are now: a number typed while it read stays.
        setReadings((boxes) => fillFromSlip(boxes, next, res.filled));
        setExam(next);
        setFilled(res.filled);
      },
    });
  // No note beside an error: the error says what happened.
  const note = read.isPending
    ? 'This takes a few seconds.'
    : read.error
      ? ''
      : landed === 0
        ? 'Nothing new to fill: the boxes the slip shows already have numbers.'
        : landed
          ? 'Check the boxes marked "From slip" against the photo.'
          : idleNote;
  return {
    exam,
    readings,
    setReadings,
    marks: marks ?? [],
    readSlip,
    reading: read.isPending,
    error: read.error ? slipError(read.error) : '',
    note,
  };
}

// The slip reading's note, or its error.
function SlipNote({ note, error }: { note: string; error: string }) {
  return (
    <>
      <p role="status" className="text-[13px] text-subtle">
        {note}
      </p>
      {error && (
        <p role="alert" className="w-full text-[13px] font-medium text-danger-ink">
          {error}
        </p>
      )}
    </>
  );
}

// Starting an exam, in two steps: first the checked-in patient and the doctor responsible (the
// visit's own to begin with); Start exam makes the empty draft, and the same window then takes its
// readings (ExamReadingsModal). `picked` opens it on one visit, its doctor being the visit's when
// listed, else the first listed (a doctor covering a colleague's patient). Mount it only while open.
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
  const [started, setStarted] = useState<Scan | null>(null);
  const start = useStartExam();
  const visit = waiting.find((v) => v.id === visitId);
  if (started) return <ExamReadingsModal scan={started} onClose={onClose} />;
  return (
    <Modal
      onClose={onClose}
      title="Start exam"
      description="Choose the checked-in patient and the doctor. The readings come next."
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
      </div>
      <FormFooter
        error={start.error ? examError(start.error) : ''}
        label={start.isPending ? 'Starting…' : 'Start exam'}
        disabled={!visit?.patientId || !doctorId || !current || start.isPending}
        onCancel={onClose}
        onSave={() => {
          if (!visit?.patientId || !current) return;
          start.mutate(
            {
              patientId: visit.patientId,
              branchId: current.id,
              appointmentId: visit.id,
              optometristId: doctorId,
            },
            { onSuccess: setStarted },
          );
        }}
      />
    </Modal>
  );
}

// A draft exam's readings: take the slip photo (it is read at once and fills the empty boxes, each
// marked "From slip" to check) or type the numbers, then save them to the draft. Opened by Start
// exam, or from the exam's card. Mount it only while open.
export function ExamReadingsModal({ scan, onClose }: { scan: Scan; onClose: () => void }) {
  const slip = useSlipBoxes(scan, 'The photo is read at once and fills the empty boxes.');
  const [photoTaken, setPhotoTaken] = useState(Boolean(scan.hasPhoto));
  const attach = useAttachPhoto();
  const save = useSaveReadings();
  const { error, setError, boxes, refused } = useRefusal();
  return (
    <Modal
      onClose={onClose}
      title="Exam readings"
      description={[scan.patient, scan.doctor].filter(Boolean).join(' · ')}
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center gap-3">
          {/* Our own button: the browser's file box says "Choose file" even when it opens the
              camera. capture opens the back camera on a phone; a computer picks a file. */}
          <label
            className={cn(
              outlineButton,
              'w-full cursor-pointer gap-2 sm:w-auto',
              (attach.isPending || slip.reading) && 'pointer-events-none opacity-50',
            )}
          >
            <Camera aria-hidden className="size-4" />
            {attach.isPending
              ? 'Saving photo…'
              : slip.reading
                ? 'Reading the slip…'
                : photoTaken
                  ? 'Retake photo'
                  : 'Take photo'}
            <input
              type="file"
              aria-label="Slip photo"
              accept={PHOTO_TYPES.join(',')}
              capture="environment"
              onChange={(e) => {
                const photo = e.target.files?.[0];
                e.target.value = '';
                if (!photo) return;
                const problem = photoProblem(photo);
                setError(problem ?? '');
                if (problem) return;
                attach.mutate(
                  { scan, photo },
                  {
                    onSuccess: () => {
                      setPhotoTaken(true);
                      slip.readSlip();
                    },
                  },
                );
              }}
              className="sr-only"
            />
          </label>
          {photoTaken && slip.error && (
            <button
              type="button"
              disabled={attach.isPending}
              onClick={slip.readSlip}
              className={outlineButton}
            >
              Read the slip
            </button>
          )}
          <SlipNote note={slip.note} error={slip.error && `${slip.error} The photo is saved.`} />
        </div>
        <ReadingFields
          value={slip.readings}
          errors={boxes}
          filled={slip.marks}
          onChange={slip.setReadings}
        />
      </div>
      <FormFooter
        error={error}
        label={save.isPending ? 'Saving…' : 'Save readings'}
        disabled={!typed(slip.readings) || save.isPending || slip.reading || attach.isPending}
        onCancel={onClose}
        onSave={() =>
          save.mutate(
            { scan, readings: toSaved(slip.readings) },
            { onSuccess: onClose, onError: refused },
          )
        }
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
  const slip = useSlipBoxes(scan, 'Fills the empty boxes from the photo.');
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
            <Loading className="p-4">Loading the slip photo…</Loading>
          )}
          <div className="flex flex-wrap items-center gap-3 border-t border-line bg-surface p-3">
            <button
              type="button"
              disabled={slip.reading}
              onClick={slip.readSlip}
              className={outlineButton}
            >
              {slip.reading ? 'Reading the slip…' : 'Read the slip'}
            </button>
            <SlipNote note={slip.note} error={slip.error} />
          </div>
        </div>
      )}
      <div className="flex flex-col gap-5">
        <ReadingFields
          value={slip.readings}
          machine={slip.exam}
          errors={boxes}
          filled={slip.marks}
          onChange={slip.setReadings}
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
            { scan, readings: toSaved(slip.readings), doctorId },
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
