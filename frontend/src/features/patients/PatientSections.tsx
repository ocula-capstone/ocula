import { outlineButton, rowAction, rowActionSolid } from '@/components/buttons';
import { Panel, PanelEmpty } from '@/components/Panel';
import { Readings, RecordItem } from '@/components/Prescriptions';
import { StatusBadge } from '@/components/Status';
import { statusTone, branchPlace, codePlace, formatPhone } from '@/lib/format';
import type { BookingStart } from '@/features/appointments/booking';
import { upcomingOf } from '@/features/appointments/rules';
import { BALANCE_CLASS, formatBirthDate } from '@/features/patients/rules';
import { dueWords, reachedWords } from '@/features/recalls/format';
import { RecallActions } from '@/features/recalls/RecallActions';
import { formatVisitDate } from '@/lib/dates';
import { formatPeso } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { Appointment, PatientProfile, Scan } from '@/types/clinic';

// The sections of the patient record, each from GET /patients/:id/history. They only show; an
// action appears when the page passes its handler (the page decides who may do what).

// Drafts and final exams. `onFinish` (doctors) puts Finish exam on each draft; `editFor` gives a
// final exam its Edit, when the person may correct it.
export function Exams({
  profile,
  today,
  onFinish,
  editFor,
}: {
  profile: PatientProfile;
  today: string;
  onFinish?: (exam: Scan) => void;
  editFor?: (exam: Scan) => (() => void) | undefined;
}) {
  const exams = profile.exams;
  return (
    <Panel title="Exams" count={exams.length}>
      {exams.length === 0 ? (
        <PanelEmpty>No exams yet.</PanelEmpty>
      ) : (
        <ul>
          {exams.map((e) => {
            const title = e.day ? `${formatVisitDate(e.day, today)}, ${e.time}` : e.time;
            const edit = e.status === 'Exam done' ? editFor?.(e) : undefined;
            return (
              <RecordItem
                key={e.id}
                title={title}
                detail={[e.doctor, codePlace(e.branch)].filter(Boolean).join(' · ')}
                badges={<StatusBadge tone={statusTone(e.status)}>{e.status}</StatusBadge>}
                action={
                  e.status === 'Needs review'
                    ? onFinish && (
                        <button
                          type="button"
                          onClick={() => onFinish(e)}
                          className={rowActionSolid}
                        >
                          Finish exam
                        </button>
                      )
                    : edit && (
                        <button
                          type="button"
                          aria-label={`Edit exam of ${title}`}
                          onClick={edit}
                          className={rowAction}
                        >
                          Edit
                        </button>
                      )
                }
              >
                <Readings od={e.od} os={e.os} add={e.add} pd={e.pd} />
              </RecordItem>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

function VisitList({ visits, today }: { visits: Appointment[]; today: string }) {
  return (
    <ul>
      {visits.map((v) => (
        <RecordItem
          key={v.id}
          title={`${formatVisitDate(v.day, today)}, ${v.time}`}
          detail={[v.service, v.doctor, codePlace(v.branch)].filter(Boolean).join(' · ')}
          badges={<StatusBadge tone={statusTone(v.status)}>{v.status}</StatusBadge>}
        />
      ))}
    </ul>
  );
}

// Upcoming visits (soonest first), then past ones (newest first).
export function Visits({ visits, today }: { visits: Appointment[]; today: string }) {
  // Open visits from today on, and any later day whatever its status (a cancelled one keeps its
  // pill).
  const open = new Set(upcomingOf(visits, today));
  const upcoming = visits.filter((v) => v.day > today || open.has(v)).reverse();
  const past = visits.filter((v) => !upcoming.includes(v));
  return (
    <Panel title="Visits" count={visits.length}>
      {visits.length === 0 && <PanelEmpty>No visits yet.</PanelEmpty>}
      {upcoming.length > 0 && (
        <>
          <h3 className="mt-2 text-[13px] font-semibold text-subtle">Upcoming</h3>
          <VisitList visits={upcoming} today={today} />
        </>
      )}
      {past.length > 0 && (
        <>
          <h3 className="mt-2 text-[13px] font-semibold text-subtle">Past</h3>
          <VisitList visits={past} today={today} />
        </>
      )}
    </Panel>
  );
}

// Staff (`onAdd`, `onOpen`) start a new order for the patient and open one to take a payment or
// print its receipt.
export function Orders({
  profile,
  today,
  onAdd,
  onOpen,
}: {
  profile: PatientProfile;
  today: string;
  onAdd?: () => void;
  onOpen?: (orderId: string) => void;
}) {
  const orders = profile.orders ?? [];
  const balance = profile.summary.balance ?? 0;
  return (
    <Panel
      title="Orders"
      count={orders.length}
      action={
        <div className="flex flex-wrap items-center gap-3">
          {balance > 0 && <span className={BALANCE_CLASS}>{formatPeso(balance)} balance</span>}
          {onAdd && (
            <button type="button" onClick={onAdd} className={rowAction}>
              New order
            </button>
          )}
        </div>
      }
    >
      {orders.length === 0 ? (
        <PanelEmpty>No orders yet.</PanelEmpty>
      ) : (
        <ul>
          {orders.map((o) => (
            <RecordItem
              key={o.id}
              title={`${o.code} · ${formatVisitDate(o.day, today)}`}
              detail={[
                `Total ${formatPeso(o.total)}`,
                `Paid ${formatPeso(o.paid)}`,
                o.balance > 0 && `Balance ${formatPeso(o.balance)}`,
                o.job && `Glasses: ${o.job}`,
              ]
                .filter(Boolean)
                .join(' · ')}
              badges={
                o.status !== 'Confirmed' && <StatusBadge tone="neutral">{o.status}</StatusBadge>
              }
              action={
                onOpen && (
                  <button
                    type="button"
                    aria-label={`Open ${o.code}`}
                    onClick={() => onOpen(o.id)}
                    className={rowAction}
                  >
                    Open
                  </button>
                )
              }
            />
          ))}
        </ul>
      )}
    </Panel>
  );
}

// The file's details. Staff get Edit, and Give app login or Reset password.
export function Details({
  profile,
  today,
  actions,
}: {
  profile: PatientProfile;
  today: string;
  actions?: { onEdit: () => void; onGiveLogin: () => void; onResetPassword: () => void };
}) {
  const p = profile.patient;
  const login = p.account
    ? [p.account.email, p.account.phone && formatPhone(p.account.phone)]
        .filter(Boolean)
        .join(' · ') + (p.account.isActive ? '' : ' (turned off)')
    : 'No login';
  const rows: [string, string | null][] = [
    ['Phone', p.phone && formatPhone(p.phone)],
    ['Birth date', p.birthDate && formatBirthDate(p.birthDate, today)],
    ['Sex', p.sex],
    ['Address', p.address],
    ['Occupation', p.occupation],
    ['Company', p.company],
    ['Home branch', p.branch && branchPlace(p.branch)],
    ['App login', login],
    ['Notes', p.notes],
  ];
  return (
    <Panel
      title="Details"
      action={
        actions && (
          <button type="button" onClick={actions.onEdit} className={rowAction}>
            Edit
          </button>
        )
      }
    >
      <dl className="flex flex-col gap-2 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex gap-3">
            <dt className="w-28 shrink-0 text-subtle">{label}</dt>
            <dd className="min-w-0 text-ink">{value || '—'}</dd>
          </div>
        ))}
      </dl>
      {actions && (
        <button
          type="button"
          onClick={p.account ? actions.onResetPassword : actions.onGiveLogin}
          className={cn(outlineButton, 'mt-4 w-full')}
        >
          {p.account ? 'Reset password' : 'Give app login'}
        </button>
      )}
    </Panel>
  );
}

// Open recalls say how late they are, closed ones how they closed. `onBook` (staff) gives each open
// one the Recalls actions: mark called, book, dismiss.
export function Recalls({
  profile,
  today,
  onBook,
}: {
  profile: PatientProfile;
  today: string;
  onBook?: (start: BookingStart) => void;
}) {
  const recalls = profile.recalls;
  return (
    <Panel title="Checkup recalls" count={recalls.length}>
      {recalls.length === 0 ? (
        <PanelEmpty>No recalls.</PanelEmpty>
      ) : (
        <ul>
          {recalls.map((r) => {
            const open = r.state === 'pending' || r.state === 'notified';
            return (
              <RecordItem
                key={r.id}
                title={formatVisitDate(r.dueDate, today)}
                detail={[
                  r.reason,
                  open ? dueWords(r) : r.state === 'booked' ? 'Booked' : 'Dismissed',
                  open && reachedWords(r),
                ]
                  .filter(Boolean)
                  .join(' · ')}
                action={open && onBook && <RecallActions recall={r} onBook={onBook} />}
              />
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
