import { useState } from 'react';
import { outlineButton, primaryButton } from '@/components/buttons';
import { Modal } from '@/components/Modal';
import { OptionMenu } from '@/components/OptionMenu';
import { PHOTO_MAX_BYTES, PHOTO_TYPES, type Readings } from '@/api/exams';
import {
  examError,
  useFinishExam,
  useSlipPhoto,
  useStartExam,
} from '@/features/auto-refractor/useExams';
import { useBranch } from '@/features/branches/branch-context';
import { cn } from '@/lib/utils';
import type { AddPair, Appointment, Reading, Scan } from '@/types/clinic';

// The Auto-refractor's two forms: starting an exam with the machine readings, and its final
// prescription.

export type Doctor = { id: string; name: string };
const EMPTY: Readings = { od: ['', '', ''], os: ['', '', ''], add: ['', ''], pd: '' };

const field =
  'h-11 w-full rounded-xl border border-field-border bg-surface px-3 text-sm text-ink tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-brand-link';

// One number box. With a `machine` value, a box the doctor changed gets a "Changed" mark, so the
// difference from the machine can be seen.
function Box({
  label,
  name,
  value,
  machine,
  onChange,
}: {
  label: string;
  name: string;
  value: string;
  machine?: string;
  onChange: (next: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-[13px] text-subtle">
      <span className="flex items-center justify-between">
        {name}
        {machine !== undefined && value !== machine && (
          <span className="rounded-full bg-warning-soft px-1.5 text-[11px] font-semibold text-warning-ink">
            Changed
          </span>
        )}
      </span>
      <input
        aria-label={`${label} ${name}`}
        value={value}
        inputMode="decimal"
        onChange={(e) => onChange(e.target.value)}
        className={field}
      />
    </label>
  );
}

// Every box of an exam or prescription: each eye's sphere, cylinder, axis and add, then the PD.
function ReadingFields({
  value,
  machine,
  onChange,
}: {
  value: Readings;
  machine?: Readings;
  onChange: (next: Readings) => void;
}) {
  const eyes = [
    { eye: 'od', label: 'Right eye (OD)', at: 0 },
    { eye: 'os', label: 'Left eye (OS)', at: 1 },
  ] as const;
  return (
    <>
      {eyes.map(({ eye, label, at }) => (
        <fieldset key={eye} className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-semibold text-ink">{label}</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(['Sphere', 'Cylinder', 'Axis'] as const).map((name, i) => (
              <Box
                key={name}
                label={label}
                name={name}
                value={value[eye][i]}
                machine={machine?.[eye][i]}
                onChange={(v) => {
                  const next = [...value[eye]] as Reading;
                  next[i] = v;
                  onChange({ ...value, [eye]: next });
                }}
              />
            ))}
            <Box
              label={label}
              name="Add"
              value={value.add[at]}
              machine={machine?.add[at]}
              onChange={(v) => {
                const add = [...value.add] as AddPair;
                add[at] = v;
                onChange({ ...value, add });
              }}
            />
          </div>
        </fieldset>
      ))}
      <div className="w-1/2 sm:w-1/4">
        <Box
          label="Both eyes"
          name="PD (mm)"
          value={value.pd}
          machine={machine?.pd}
          onChange={(pd) => onChange({ ...value, pd })}
        />
      </div>
    </>
  );
}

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
      <div className="mt-6 flex flex-wrap justify-end gap-2">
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
      </div>
    </>
  );
}

// A new exam for a checked-in visit: the readings from the machine slip, typed in, and the doctor
// responsible (the visit's own to begin with). Mount it only while open.
export function StartExamModal({
  waiting,
  doctors,
  onClose,
}: {
  waiting: Appointment[];
  doctors: Doctor[];
  onClose: () => void;
}) {
  const { current } = useBranch();
  const [visitId, setVisitId] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [readings, setReadings] = useState<Readings>(EMPTY);
  const [photo, setPhoto] = useState<File | null>(null);
  const [error, setError] = useState('');
  const start = useStartExam();
  const visit = waiting.find((v) => v.id === visitId);
  const { od, os, add, pd } = readings;
  const hasReading = Boolean(photo) || [...od, ...os, ...add, pd].some((x) => x.trim() !== '');
  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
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
        <ReadingFields value={readings} onChange={setReadings} />
        <label className="flex flex-col gap-2 text-sm font-semibold text-ink">
          Slip photo (optional)
          {/* capture opens the camera on a phone; a computer picks a file. */}
          <input
            type="file"
            accept={PHOTO_TYPES.join(',')}
            capture="environment"
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              const bad = file && (!PHOTO_TYPES.includes(file.type) || file.size > PHOTO_MAX_BYTES);
              setError(bad ? 'Use a JPEG, PNG or WebP photo of at most 10 MB.' : '');
              setPhoto(bad ? null : file);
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
              readings,
              photo,
            },
            { onSuccess: onClose, onError: (e) => setError(examError(e)) },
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
  const [error, setError] = useState('');
  const finish = useFinishExam();
  const photoUrl = useSlipPhoto(scan);
  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
      title="Final prescription"
      description={scan.patient}
    >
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
        <ReadingFields value={readings} machine={exam} onChange={setReadings} />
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
            { scan, readings, doctorId },
            { onSuccess: onClose, onError: (e) => setError(examError(e)) },
          )
        }
      />
    </Modal>
  );
}
