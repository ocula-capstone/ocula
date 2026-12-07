import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { getPatientHistory } from '@/api/patients';
import { ErrorState } from '@/components/EmptyState';
import { AddAndPd, EyeReading } from '@/components/EyeReading';
import { PageHeader } from '@/components/PageHeader';
import { Panel, PanelEmpty } from '@/components/Panel';
import { StatusBadge } from '@/components/Status';
import { statusTone } from '@/components/statusTone';
import { upcomingOf } from '@/features/appointments/rules';
import {
  BALANCE_CLASS,
  formatBirthDate,
  formatLastVisit,
  formatVisitDate,
} from '@/features/patients/format';
import { dueWords } from '@/features/recalls/format';
import { branchPlace, codePlace } from '@/lib/branchName';
import { manilaToday } from '@/lib/dates';
import { formatPeso } from '@/lib/money';
import { plural } from '@/lib/format';
import { formatPhone } from '@/lib/phone';
import type { AddPair, Appointment, PatientProfile, Reading } from '@/types/clinic';

// One patient's whole file (GET /patients/:id/history), opened from the patient list: prescriptions,
// exams, visits, orders (staff only) and recalls from both branches, newest first. On a phone the
// sections stack, prescriptions first.
export function PatientProfilePage() {
  const { id = '' } = useParams();
  const { data, error, refetch } = useQuery({
    queryKey: ['patients', id, 'history'],
    queryFn: () => getPatientHistory(id),
  });
  const back = (
    <Link
      to=".."
      relative="path"
      className="text-sm font-medium text-brand-link underline-offset-4 hover:underline"
    >
      ← Patient records
    </Link>
  );
  if (!data)
    return (
      <>
        {back}
        {error ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : (
          <p className="text-sm text-subtle">Loading the record…</p>
        )}
      </>
    );

  const { patient, summary } = data;
  const today = manilaToday();
  return (
    <>
      {back}
      <PageHeader
        title={patient.name}
        description={[
          patient.code,
          plural(summary.visits, 'visit'),
          `Last visit: ${formatLastVisit(summary.lastVisit, today)}`,
        ].join(' · ')}
      />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <Prescriptions profile={data} today={today} />
          <Exams profile={data} today={today} />
          <Visits visits={data.visits} today={today} />
          {data.orders && <Orders profile={data} today={today} />}
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <Details profile={data} today={today} />
          <Recalls profile={data} today={today} />
        </div>
      </div>
    </>
  );
}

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

// One item of a section: a title line with badges, a detail line, then anything under it.
function Item({
  title,
  detail,
  badges,
  children,
}: {
  title: string;
  detail?: string;
  badges?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li className="border-t border-line py-3 first:border-t-0">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-semibold text-ink">{title}</p>
        {badges}
      </div>
      {detail && <p className="mt-0.5 text-[13px] text-subtle">{detail}</p>}
      {children}
    </li>
  );
}

// The current prescription first, then the rest newest first; expired ones are marked.
function Prescriptions({ profile, today }: { profile: PatientProfile; today: string }) {
  const current = profile.summary.currentPrescriptionId;
  const list = [...profile.prescriptions].sort(
    (a, b) => Number(b.id === current) - Number(a.id === current),
  );
  return (
    <Panel title="Prescriptions" count={list.length}>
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

function Exams({ profile, today }: { profile: PatientProfile; today: string }) {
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
function Visits({ visits, today }: { visits: Appointment[]; today: string }) {
  // Open visits from today on, and any later day whatever its status (a cancelled one keeps its pill).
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

function Orders({ profile, today }: { profile: PatientProfile; today: string }) {
  const orders = profile.orders ?? [];
  const balance = profile.summary.balance ?? 0;
  return (
    <Panel
      title="Orders"
      count={orders.length}
      action={balance > 0 && <span className={BALANCE_CLASS}>{formatPeso(balance)} balance</span>}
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
            />
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Details({ profile, today }: { profile: PatientProfile; today: string }) {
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
    <Panel title="Details">
      <dl className="flex flex-col gap-2 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex gap-3">
            <dt className="w-28 shrink-0 text-subtle">{label}</dt>
            <dd className="min-w-0 text-ink">{value || '—'}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

// Open recalls say how late they are; closed ones say how they closed.
function Recalls({ profile, today }: { profile: PatientProfile; today: string }) {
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
                detail={`${r.reason} · ${open ? dueWords(r) : r.state === 'booked' ? 'Booked' : 'Dismissed'}`}
              />
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
