import { useState } from 'react';
import { actionButton, outlineButton } from '@/components/common/buttons';
import { Modal } from '@/components/common/Modal';
import { OptionMenu } from '@/components/common/OptionMenu';
import { saveFinalPrescription } from '@/features/auto-refractor/store';
import { cn } from '@/lib/utils';
import type { Reading, Scan } from '@/types/clinic';

const field =
  'h-11 w-full rounded-xl border border-field-border bg-surface px-3 text-sm text-ink tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-brand-link';

// One eye's three boxes. Each starts as the machine's number; a box the doctor changed gets a
// "Changed" mark, so the difference from the machine reading can be seen.
function EyeFields({
  label,
  machine,
  value,
  onChange,
}: {
  label: string;
  machine: Reading;
  value: Reading;
  onChange: (next: Reading) => void;
}) {
  const names = ['Sphere', 'Cylinder', 'Axis'];
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-semibold text-ink">{label}</legend>
      <div className="grid grid-cols-3 gap-2">
        {names.map((name, i) => (
          <label key={name} className="flex flex-col gap-1 text-[13px] text-subtle">
            <span className="flex items-center justify-between">
              {name}
              {value[i] !== machine[i] && (
                <span className="rounded-full bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-900 dark:bg-amber-400/15 dark:text-amber-200">
                  Changed
                </span>
              )}
            </span>
            <input
              aria-label={`${label} ${name}`}
              value={value[i]}
              inputMode="decimal"
              onChange={(e) => {
                const next = [...value] as Reading;
                next[i] = e.target.value;
                onChange(next);
              }}
              className={field}
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

// Demo only. The final prescription starts as a copy of the machine reading; staff change only what
// the doctor changed, pick who prescribed it, and save. Mount it only while open.
export function FinalPrescriptionModal({
  scan,
  doctors,
  onClose,
}: {
  scan: Scan;
  doctors: string[];
  onClose: () => void;
}) {
  const [od, setOd] = useState<Reading>(scan.od);
  const [os, setOs] = useState<Reading>(scan.os);
  const [doctor, setDoctor] = useState('');
  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
      title="Final prescription"
      description={`${scan.patient} · Demo only`}
    >
      <div className="flex flex-col gap-5">
        <EyeFields label="Right eye (OD)" machine={scan.od} value={od} onChange={setOd} />
        <EyeFields label="Left eye (OS)" machine={scan.os} value={os} onChange={setOs} />
        <div className="flex flex-col gap-2">
          <span className="text-sm font-semibold text-ink">Prescribed by</span>
          <OptionMenu
            bare
            label="Prescribed by"
            summary={doctor || 'Choose a doctor'}
            options={doctors.map((d) => ({ value: d, label: d }))}
            selected={[doctor]}
            onChange={([d]) => setDoctor(d)}
            className="min-h-11 w-full justify-between rounded-xl border-field-border lg:min-h-11"
          />
        </div>
      </div>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onClose} className={outlineButton}>
          Cancel
        </button>
        <button
          type="button"
          disabled={!doctor}
          onClick={() => {
            saveFinalPrescription({ ...scan, od, os }, doctor);
            onClose();
          }}
          className={cn(actionButton, 'disabled:pointer-events-none disabled:opacity-50')}
        >
          Save final prescription
        </button>
      </div>
    </Modal>
  );
}
