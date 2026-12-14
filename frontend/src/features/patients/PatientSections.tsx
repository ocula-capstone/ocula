import type { ReactNode } from 'react';
import { outlineButton, rowAction, rowActionSolid } from '@/components/buttons';
import { AddAndPd, EyeReading } from '@/components/EyeReading';
import { Panel, PanelEmpty } from '@/components/Panel';
import { StatusBadge } from '@/components/Status';
import { statusTone } from '@/components/statusTone';
import type { BookingStart } from '@/features/appointments/booking';
import { upcomingOf } from '@/features/appointments/rules';
import {
  BALANCE_CLASS,
  consentWords,
  formatBirthDate,
  formatVisitDate,
} from '@/features/patients/format';
import { dueWords, reachedWords } from '@/features/recalls/format';
import { RecallActions } from '@/features/recalls/RecallActions';
import { branchPlace, codePlace } from '@/lib/branchName';
import { formatPeso } from '@/lib/money';
import { formatPhone } from '@/lib/phone';
import { cn } from '@/lib/utils';
import type { AddPair, Appointment, PatientProfile, Reading, Scan } from '@/types/clinic';

// The sections of the patient record, each from GET /patients/:id/history. They only show; an
// action appears when the page passes its handler (the page decides who may do what).

function Readings({ od, os, add, pd }: { od: Reading; os: Reading; add?: AddPair; pd?: string }) {
  return (
    <div className="mt-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <EyeReading label="OD" reading={od} />
        <EyeReading label="OS" reading={os} />
      </div>
      <AddAndPd add={add} pd={pd} />
    </div>
  );
}

// One item of a section: a title line with badges (and an action at the right), a detail line, then
// anything under it.
function Item({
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
  profile,
  today,
  onAdd,
}: {
  profile: PatientProfile;
  today: string;
  onAdd?: () => void;
}) {
  const current = profile.summary.currentPrescriptionId;
  const list = [...profile.prescriptions].sort(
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
            <Item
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
            </Item>
          ))}
        </ul>
      )}
    </Panel>
  );
}

// Drafts and final exams. `onFinish` (doctors) puts Finish exam on each draft.
export function Exams({
  profile,
  today,
  onFinish,
}: {
  profile: PatientProfile;
  today: string;
  onFinish?: (exam: Scan) => void;
}) {
  const exams = profile.exams;
  return (
    <Panel title="Exams" count={exams.length}>
      {exams.length === 0 ? (
        <PanelEmpty>No exams yet.</PanelEmpty>
      ) : (
        <ul>
          {exams.map((e) => (
            <Item
              key={e.id}
              title={e.day ? `${formatVisitDate(e.day, today)}, ${e.time}` : e.time}
              detail={[e.doctor, codePlace(e.branch)].filter(Boolean).join(' · ')}
              badges={<StatusBadge tone={statusTone(e.status)}>{e.status}</StatusBadge>}
              action={
                onFinish &&
                e.status === 'Needs review' && (
                  <button type="button" onClick={() => onFinish(e)} className={rowActionSolid}>
                    Finish exam
                  </button>
                )
              }
            >
              <Readings od={e.od} os={e.os} add={e.add} pd={e.pd} />
            </Item>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function VisitList({ visits, today }: { visits: Appointment[]; today: string }) {
  return (
    <ul>
      {visits.map((v) => (
        <Item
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
            <Item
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
  actions?: {
    onEdit: () => void;
    onGiveLogin: () => void;
    onResetPassword: () => void;
    // The patient signed the Data Privacy form at the desk.
    onRecordConsent: () => void;
  };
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
    ['Data privacy', consentWords(p.consent)],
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
      {actions && !p.consent && (
        <button
          type="button"
          onClick={actions.onRecordConsent}
          className={cn(outlineButton, 'mt-2 w-full')}
        >
          Record privacy consent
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
              <Item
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
