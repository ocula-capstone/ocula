import type { ReactNode } from 'react';
import { CalendarPlus } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { Avatar } from '@/components/Avatar';
import { CallLink } from '@/components/CallLink';
import { iconOutlineButton, outlineButton } from '@/components/buttons';
import { DataTable, type Column } from '@/components/DataTable';
import {
  BALANCE_CLASS,
  formatLastVisit,
  recallClass,
  recallStatus,
} from '@/features/patients/format';
import { branchPlace } from '@/lib/branchName';
import { rowClick } from '@/lib/rowClick';
import { formatPesoShort } from '@/lib/money';
import { formatPhone } from '@/lib/phone';
import type { PatientSummary } from '@/types/clinic';
import { StatusBadge, type StatusTone } from '@/components/Status';
import { cn } from '@/lib/utils';

// A patient's name opens their record (patients/:id); so does a click anywhere on the row or card.
const NAME_LINK =
  'block rounded text-sm font-semibold text-ink underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-brand-link';

// The columns of the patient table. Each row ends with a call button when the patient has a phone,
// and staff also get a book button; the Company tab adds each patient's employer.
function patientColumns(
  today: string,
  onBook?: (p: PatientSummary) => void,
  showCompany?: boolean,
): Column<PatientSummary>[] {
  const columns: Column<PatientSummary>[] = [
    {
      key: 'patient',
      header: 'Patient',
      cell: (p) => (
        <span className="flex items-center gap-3">
          <Avatar name={p.name} />
          <span>
            <Link to={p.id} className={NAME_LINK}>
              {p.name}
            </Link>
            <span className="block text-[13px] font-normal text-subtle">{p.code}</span>
          </span>
        </span>
      ),
    },
    {
      key: 'phone',
      header: 'Phone',
      cell: (p) => <span className="tabular-nums">{p.phone ? formatPhone(p.phone) : '—'}</span>,
    },
    { key: 'last', header: 'Last visit', cell: (p) => formatLastVisit(p.lastVisit, today) },
    {
      key: 'recall',
      header: 'Next recall',
      cell: (p) => {
        const { text, tone } = recallStatus(p.nextRecall, today);
        return <span className={recallClass(tone) || 'text-ink'}>{text}</span>;
      },
    },
    { key: 'branch', header: 'Branch', cell: (p) => (p.branch ? branchPlace(p.branch) : '—') },
    {
      key: 'balance',
      header: 'Balance',
      className: 'text-right',
      cell: (p) =>
        p.balance > 0 ? (
          <span className={BALANCE_CLASS}>{formatPesoShort(p.balance)}</span>
        ) : (
          <span aria-label="No balance" className="text-subtle">
            —
          </span>
        ),
    },
  ];
  if (showCompany)
    columns.splice(1, 0, { key: 'company', header: 'Company', cell: (p) => p.company ?? '—' });
  columns.push({
    key: 'actions',
    header: 'Actions',
    hideHeader: true,
    className: 'w-28 text-right',
    cell: (p) => (
      <span className="flex items-center justify-end gap-2">
        {p.phone && <CallLink variant="icon" phone={p.phone} name={p.name} />}
        {onBook && (
          <button
            type="button"
            onClick={() => onBook(p)}
            aria-label={`Book an appointment for ${p.name}`}
            className={iconOutlineButton}
          >
            <CalendarPlus aria-hidden className="size-[18px]" strokeWidth={1.8} />
          </button>
        )}
      </span>
    ),
  });
  return columns;
}

// The one word on a card's badge: what needs doing about this patient, most urgent first.
function standing(p: PatientSummary, today: string): { text: string; tone: StatusTone } {
  const { tone } = recallStatus(p.nextRecall, today);
  if (tone === 'overdue') return { text: 'Overdue', tone: 'danger' };
  if (tone === 'today') return { text: 'Due today', tone: 'warning' };
  if (p.balance > 0) return { text: 'Has balance', tone: 'warning' };
  return { text: 'Up to date', tone: 'success' };
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <p className="min-w-0 text-[13px]">
      <span className="text-subtle">{label}:</span>{' '}
      <span className="font-medium text-ink">{children}</span>
    </p>
  );
}

// The patients as cards, three across on a wide screen: initials, name and ID, a status badge and a
// call button (with a phone), then branch, phone, last visit, total visits, next recall and
// balance. With `onBook` (staff) each card
// has Book an appointment, which opens the booking window for that patient.
export function PatientCards({
  patients,
  today,
  onBook,
}: {
  patients: PatientSummary[];
  today: string;
  onBook?: (p: PatientSummary) => void;
}) {
  const navigate = useNavigate();
  return (
    <ul
      aria-label="Patients"
      className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2 xl:grid-cols-3"
    >
      {patients.map((p) => {
        const badge = standing(p, today);
        const recall = recallStatus(p.nextRecall, today);
        return (
          <li
            key={p.id}
            onClick={rowClick(() => navigate(p.id))}
            className="flex min-w-0 cursor-pointer flex-col gap-4 rounded-2xl border border-line bg-surface p-5 hover:border-brand-link"
          >
            <div className="flex items-start gap-3">
              <Avatar name={p.name} className="size-11" />
              <div className="min-w-0 flex-1">
                <Link to={p.id} className={cn(NAME_LINK, 'line-clamp-2 text-base break-words')}>
                  {p.name}
                </Link>
                <p className="text-[13px] text-subtle tabular-nums">{p.code}</p>
              </div>
              <StatusBadge tone={badge.tone}>{badge.text}</StatusBadge>
              {p.phone && <CallLink variant="icon" phone={p.phone} name={p.name} />}
            </div>
            <div className="grid grid-cols-1 gap-x-4 gap-y-2 min-[360px]:grid-cols-2">
              {p.company && <Detail label="Company">{p.company}</Detail>}
              <Detail label="Branch">{p.branch ? branchPlace(p.branch) : '—'}</Detail>
              <Detail label="Phone">
                <span className="tabular-nums">{p.phone ? formatPhone(p.phone) : '—'}</span>
              </Detail>
              <Detail label="Last visit">{formatLastVisit(p.lastVisit, today)}</Detail>
              <Detail label="Visits">{p.visits}</Detail>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 min-[360px]:col-span-2">
                <Detail label="Next recall">
                  <span className={recallClass(recall.tone)}>{recall.text}</span>
                </Detail>
                {p.balance > 0 && (
                  <Detail label="Balance">
                    <span className={BALANCE_CLASS}>{formatPesoShort(p.balance)}</span>
                  </Detail>
                )}
              </div>
            </div>
            {onBook && (
              <button
                type="button"
                onClick={() => onBook(p)}
                aria-label={`Book an appointment for ${p.name}`}
                className={cn(outlineButton, 'mt-auto w-full gap-2')}
              >
                <CalendarPlus aria-hidden className="size-[18px]" strokeWidth={1.8} />
                Book an appointment
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// The patient list as a table, for wide screens. The cards above are the same list for phones.
export function PatientTable({
  patients,
  today,
  onBook,
  isLoading,
  error,
  onRetry,
  footer,
  emptyTitle,
  emptyDescription,
  showCompany,
}: {
  patients: PatientSummary[];
  today: string;
  onBook?: (p: PatientSummary) => void;
  showCompany?: boolean;
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
  footer?: ReactNode;
  emptyTitle: string;
  emptyDescription?: string;
}) {
  const navigate = useNavigate();
  return (
    <DataTable
      columns={patientColumns(today, onBook, showCompany)}
      rows={patients}
      getRowId={(p) => p.id}
      isLoading={isLoading}
      error={error}
      onRetry={onRetry}
      rowClassName="h-[60px]"
      onRowClick={(p) => navigate(p.id)}
      footer={footer}
      emptyTitle={emptyTitle}
      emptyDescription={emptyDescription}
      label="Patients"
    />
  );
}
