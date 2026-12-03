import { useState } from 'react';
import { outlineButton, primaryButton } from '@/components/buttons';
import { EmptyState } from '@/components/EmptyState';
import { EyeReading } from '@/components/EyeReading';
import { FilterTabs } from '@/components/FilterTabs';
import { OptionMenu } from '@/components/OptionMenu';
import { PageHeader, PrimaryAction } from '@/components/PageHeader';
import { StatusBadge } from '@/components/Status';
import { statusTone } from '@/components/statusTone';
import { useBranchAppointments } from '@/features/appointments/store';
import { addSampleReading, useScans, saveFinalPrescription } from '@/features/auto-refractor/store';
import { useBranch } from '@/features/branches/branch-context';
import { manilaToday } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { doctors } from '@/mocks/samples';
import type { Scan, Reading } from '@/types/clinic';
import { Modal } from '@/components/Modal';

const TABS = ['All', 'Needs review', 'Exam done'];

// One card per scan. The first reading added to a waiting visit starts its exam; saving the final
// prescription finishes it. "Demo only" parts stand in for the slip photo and the real prescription
// screen, and are easy to find and replace.
export function AutoRefractorPage() {
  const { current } = useBranch();
  const { visits } = useBranchAppointments();
  const scans = useScans();
  const [tab, setTab] = useState('All');
  const [visitId, setVisitId] = useState('');
  const [finishing, setFinishing] = useState<Scan | null>(null);
  const shown = scans.filter(
    (scan) => (!current || scan.branch === current.code) && (tab === 'All' || scan.status === tab),
  );

  const today = manilaToday();
  const waiting = visits.filter((v) => v.status === 'Waiting' && v.day === today);
  const chosen = waiting.find((v) => v.id === visitId);

  return (
    <>
      <PageHeader
        title="Auto-refractor"
        description={current ? `Today's scans at ${current.name}` : "Today's scans"}
        actions={<PrimaryAction label="New scan" />}
      />
      <section
        aria-label="Demo only: add a sample reading"
        className="flex flex-col gap-3 rounded-2xl border border-dashed border-field-border bg-surface p-4 lg:flex-row lg:items-end lg:p-5"
      >
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold tracking-wide text-subtle uppercase">Demo only</p>
          <p className="mt-1 text-sm text-ink">
            Stands in for the slip photo or typing the numbers. Adding a reading to a waiting visit
            starts its exam.
          </p>
        </div>
        <div className="w-full lg:w-72">
          <OptionMenu
            bare
            label="Waiting visit"
            summary={
              chosen
                ? `${chosen.patient}, ${chosen.time}`
                : waiting.length === 0
                  ? 'No one is waiting'
                  : 'Choose a waiting visit'
            }
            options={waiting.map((v) => ({ value: v.id, label: `${v.patient}, ${v.time}` }))}
            selected={[visitId]}
            onChange={([id]) => setVisitId(id)}
          />
        </div>
        <button
          type="button"
          disabled={!chosen}
          onClick={() => {
            if (!chosen) return;
            addSampleReading(chosen);
            setVisitId('');
          }}
          className={cn(primaryButton, 'disabled:pointer-events-none disabled:opacity-50')}
        >
          Add sample reading
        </button>
      </section>
      <div className="flex flex-wrap items-center gap-3">
        <FilterTabs label="Status" options={TABS} value={tab} onChange={setTab} />
      </div>
      {shown.length === 0 && (
        <EmptyState
          title={scans.length === 0 ? 'No scans yet today' : 'No scans in this tab'}
          description={
            scans.length === 0 ? 'Scans appear here once they are taken.' : 'Try another tab.'
          }
        />
      )}
      <ul className="grid gap-4 lg:grid-cols-2">
        {shown.map((scan) => {
          const visit = visits.find((v) => v.id === scan.visitId);
          return (
            <li key={scan.id} className="rounded-2xl border border-line bg-surface p-4 lg:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-ink">{scan.patient}</h2>
                  <p className="text-sm text-subtle">Scanned {scan.time}</p>
                </div>
                <StatusBadge tone={statusTone(scan.status)}>{scan.status}</StatusBadge>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <EyeReading label="Right eye (OD)" reading={scan.od} />
                <EyeReading label="Left eye (OS)" reading={scan.os} />
              </div>
              {scan.status === 'Needs review' && visit?.status === 'In exam' && (
                <button
                  type="button"
                  onClick={() => setFinishing(scan)}
                  className={cn(outlineButton, 'mt-4 w-full sm:w-auto')}
                >
                  Save final prescription
                  <span className="sr-only"> for {scan.patient} (demo only)</span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {finishing && (
        <FinalPrescriptionModal
          scan={finishing}
          doctors={doctors}
          onClose={() => setFinishing(null)}
        />
      )}
    </>
  );
}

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
                <span className="rounded-full bg-warning-soft px-1.5 text-[11px] font-semibold text-warning-ink">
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
function FinalPrescriptionModal({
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
          className={cn(primaryButton, 'disabled:pointer-events-none disabled:opacity-50')}
        >
          Save final prescription
        </button>
      </div>
    </Modal>
  );
}
