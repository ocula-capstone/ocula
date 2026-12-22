import type { ReactNode } from 'react';
import { rowAction } from '@/components/buttons';
import { Readings } from '@/components/EyeReading';
import { Panel, PanelEmpty } from '@/components/Panel';
import { StatusBadge } from '@/components/Status';
import { formatVisitDate } from '@/lib/dates';
import type { Prescription } from '@/types/clinic';

// A patient's prescriptions, shown in the staff record and the patient's own records, and the
// record item it is drawn with (the record's other sections use it too).

// One item of a section: a title line with badges (and an action at the right), a detail line, then
// anything under it.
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

// The current prescription first, then the rest newest first; expired ones are marked. `onAdd` puts
// Add outside prescription in the corner.
export function Prescriptions({
  prescriptions,
  current,
  today,
  onAdd,
}: {
  prescriptions: Prescription[];
  current?: string | null;
  today: string;
  onAdd?: () => void;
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
      {list.length === 0 ? (
        <PanelEmpty>No prescriptions yet.</PanelEmpty>
      ) : (
        <ul>
          {list.map((rx) => (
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
            >
              <Readings od={rx.od} os={rx.os} add={rx.add} pd={rx.pd} />
            </RecordItem>
          ))}
        </ul>
      )}
    </Panel>
  );
}
