import { rowAction } from '@/components/buttons';
import { Readings } from '@/components/EyeReading';
import { RecordItem } from '@/components/RecordItem';
import { Panel, PanelEmpty } from '@/components/Panel';
import { StatusBadge } from '@/components/Status';
import { formatVisitDate } from '@/lib/dates';
import type { Prescription } from '@/types/clinic';

// A patient's prescriptions, shown in the staff record and the patient's own records.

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
