import { rowAction } from '@/components/buttons';
import { Panel, PanelData, PanelEmpty } from '@/components/Panel';
import { StatusBadge } from '@/components/Status';
import { formatVisitDate } from '@/lib/dates';
import type { LoadState } from '@/lib/useRefresh';
import type { Prescription, AddPair, Reading } from '@/types/clinic';
import type { ReactNode } from 'react';

// A patient's prescriptions, shown in the staff record and the patient's own records.

// The current prescription first, then the rest newest first; expired ones are marked. `onAdd` puts
// Add outside prescription in the corner and `editFor` Edit on each the person may correct; `load`
// shows their own loading or error inside the card.
export function Prescriptions({
  prescriptions,
  current,
  today,
  onAdd,
  editFor,
  load = { isLoading: false, error: null, retry: () => {} },
}: {
  prescriptions: Prescription[];
  current?: string | null;
  today: string;
  onAdd?: () => void;
  editFor?: (rx: Prescription) => (() => void) | undefined;
  load?: LoadState;
}) {
  const list = [...prescriptions].sort(
    (a, b) => Number(b.id === current) - Number(a.id === current),
  );
  return (
    <Panel
      title="Prescriptions"
      count={list.length}
      action={
        onAdd && (
          <button type="button" onClick={onAdd} className={rowAction}>
            Add outside prescription
          </button>
        )
      }
    >
      <PanelData {...load}>
        {list.length === 0 ? (
          <PanelEmpty>No prescriptions yet.</PanelEmpty>
        ) : (
          <ul>
            {list.map((rx) => {
              const edit = editFor?.(rx);
              return (
                <RecordItem
                  key={rx.id}
                  title={formatVisitDate(rx.day, today)}
                  detail={[
                    rx.doctor ?? 'No doctor named',
                    rx.outside && 'Outside prescription',
                    rx.contactLens && 'Contact lenses',
                    rx.expiresOn &&
                      `${rx.isExpired ? 'Expired' : 'Expires'} ${formatVisitDate(rx.expiresOn, today)}`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  badges={
                    rx.id === current ? (
                      <StatusBadge tone="success">Current</StatusBadge>
                    ) : (
                      rx.isExpired && <StatusBadge tone="neutral">Expired</StatusBadge>
                    )
                  }
                  action={
                    edit && (
                      <button
                        type="button"
                        aria-label={`Edit prescription of ${formatVisitDate(rx.day, today)}`}
                        onClick={edit}
                        className={rowAction}
                      >
                        Edit
                      </button>
                    )
                  }
                >
                  <Readings od={rx.od} os={rx.os} add={rx.add} pd={rx.pd} notes={rx.notes} />
                </RecordItem>
              );
            })}
          </ul>
        )}
      </PanelData>
    </Panel>
  );
}

// One eye's prescription: sphere, cylinder and axis.
export function EyeReading({ label, reading }: { label: string; reading: Reading }) {
  const [sphere, cylinder, axis] = reading;
  return (
    <div className="rounded-xl bg-page p-4">
      <h3 className="text-sm font-semibold text-ink">{label}</h3>
      <dl className="mt-3 grid grid-cols-3 gap-2">
        {[
          ['Sphere', sphere],
          ['Cylinder', cylinder],
          ['Axis', axis],
        ].map(([name, value]) => (
          <div key={name}>
            <dt className="text-sm text-subtle">{name}</dt>
            <dd className="mt-0.5 text-lg font-bold tracking-tight text-ink tabular-nums">
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

// The reading add and PD under the eyes, when they were measured, then a prescription's notes.
export function AddAndPd({
  add,
  pd,
  notes,
}: {
  add?: AddPair;
  pd?: string;
  notes?: string | null;
}) {
  const [od, os] = add ?? ['', ''];
  const parts = [
    (od || os) && `Add ${od || '—'} (OD) · ${os || '—'} (OS)`,
    pd && `PD ${pd} mm`,
  ].filter(Boolean);
  return (
    <>
      {parts.length > 0 && (
        <p className="mt-3 text-sm text-subtle tabular-nums">{parts.join(' · ')}</p>
      )}
      {notes && <p className="mt-3 text-sm break-words whitespace-pre-line text-ink">{notes}</p>}
    </>
  );
}

// Both eyes, then the add and PD.
export function Readings({
  od,
  os,
  add,
  pd,
  notes,
}: {
  od: Reading;
  os: Reading;
  add?: AddPair;
  pd?: string;
  notes?: string | null;
}) {
  return (
    <div className="mt-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <EyeReading label="OD" reading={od} />
        <EyeReading label="OS" reading={os} />
      </div>
      <AddAndPd add={add} pd={pd} notes={notes} />
    </div>
  );
}

// One item of a patient record section (Prescriptions and the record page): a title line with badges
// (and an action at the right), a detail line, then anything under it.
export function RecordItem({
  title,
  detail,
  badges,
  action,
  children,
}: {
  title: string;
  detail?: string;
  badges?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li className="border-t border-line py-3 first:border-t-0">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-semibold text-ink">{title}</p>
        {badges}
        {action && <div className="ml-auto">{action}</div>}
      </div>
      {detail && <p className="mt-0.5 text-[13px] text-subtle">{detail}</p>}
      {children}
    </li>
  );
}
