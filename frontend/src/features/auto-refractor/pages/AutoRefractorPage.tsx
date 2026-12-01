import { useState } from 'react';
import { outlineButton, primaryButton } from '@/components/common/buttons';
import { EmptyState } from '@/components/common/EmptyState';
import { EyeReading } from '@/components/common/EyeReading';
import { FilterTabs } from '@/components/common/FilterTabs';
import { OptionMenu } from '@/components/common/OptionMenu';
import { PageHeader } from '@/components/common/PageHeader';
import { PrimaryAction } from '@/components/common/PrimaryAction';
import { StatusBadge } from '@/components/common/StatusBadge';
import { statusTone } from '@/components/common/statusTone';
import { useAppointments } from '@/features/appointments/store';
import { FinalPrescriptionModal } from '@/features/auto-refractor/components/FinalPrescriptionModal';
import { addSampleReading, useScans } from '@/features/auto-refractor/store';
import { useBranch } from '@/features/branches/branch-context';
import { manilaToday } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { doctors } from '@/mocks/data/samples';
import type { Scan } from '@/types/clinic';

const TABS = ['All', 'Needs review', 'Exam done'];

// One card per scan. The first reading added to a waiting visit starts its exam; saving the final
// prescription finishes it. "Demo only" parts stand in for the slip photo and the real prescription
// screen, and are easy to find and replace.
export function AutoRefractorPage() {
  const { current } = useBranch();
  const { visits } = useAppointments();
  const scans = useScans();
  const [tab, setTab] = useState('All');
  const [visitId, setVisitId] = useState('');
  const [finishing, setFinishing] = useState<Scan | null>(null);
  const shown = scans.filter((scan) => tab === 'All' || scan.status === tab);

  const today = manilaToday();
  const waiting = visits.filter(
    (v) => v.status === 'Waiting' && v.day === today && (!current || v.branch === current.code),
  );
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
            className="min-h-11 w-full justify-between rounded-xl border-field-border lg:min-h-11"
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
