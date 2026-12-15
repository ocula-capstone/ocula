import { useState } from 'react';
import { Link } from 'react-router';
import { AUDIT_PAGE_SIZE } from '@/api/audit';
import { ROLE_LABEL } from '@/app/nav';
import { outlineButton, rowAction } from '@/components/buttons';
import { ErrorState } from '@/components/EmptyState';
import { FormField, FormSelect } from '@/components/FormField';
import { PageHeader } from '@/components/PageHeader';
import { Panel, PanelEmpty } from '@/components/Panel';
import { ACTION_FILTERS, actionWords, entryLink } from '@/features/audit/format';
import { useAuditLog } from '@/features/audit/useAuditLog';
import { useUsers } from '@/features/users/useUsers';
import { formatManilaTime, formatShortDate, manilaDayKey } from '@/lib/dates';
import type { Role } from '@/types/auth';

// The admin's audit log: who did what and when (sign-ins, accounts, patient files, visits, exams,
// orders and payments, stock, doctor changes, settings, password resets), newest first. Filter by
// what, by who and by days; pages of 50.
export function AuditLogPage() {
  const [action, setAction] = useState('');
  const [userId, setUserId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const people = useUsers(undefined, '').users;
  const { entries, total, isLoading, error, retry } = useAuditLog({
    action,
    userId,
    from,
    to,
    page,
  });
  const pages = Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE));
  // Any filter change starts again from the newest.
  const filter =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setPage(1);
    };

  return (
    <>
      <PageHeader
        title="Audit log"
        description="Who did what in the clinic's system, newest first."
      />
      <div className="grid gap-4 rounded-2xl border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-4">
        <FormSelect
          label="What"
          name="audit-action"
          value={action}
          onChange={(e) => filter(setAction)(e.target.value)}
        >
          {ACTION_FILTERS.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </FormSelect>
        <FormSelect
          label="Who"
          name="audit-user"
          value={userId}
          onChange={(e) => filter(setUserId)(e.target.value)}
        >
          <option value="">Everyone</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.fullName}
            </option>
          ))}
        </FormSelect>
        <FormField
          label="From"
          name="audit-from"
          type="date"
          value={from}
          onChange={(e) => filter(setFrom)(e.target.value)}
        />
        <FormField
          label="To"
          name="audit-to"
          type="date"
          value={to}
          onChange={(e) => filter(setTo)(e.target.value)}
        />
      </div>
      {error ? (
        <ErrorState error={error} onRetry={retry} />
      ) : (
        <Panel title="Entries" count={total}>
          {isLoading && <PanelEmpty>Loading the log…</PanelEmpty>}
          {!isLoading && entries.length === 0 && <PanelEmpty>Nothing matches.</PanelEmpty>}
          <ul className="divide-y divide-line">
            {entries.map((e) => (
              <li key={e.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-2 py-3">
                <span className="w-36 shrink-0 text-[13px] text-subtle tabular-nums">
                  {formatShortDate(manilaDayKey(e.createdAt))}, {formatManilaTime(e.createdAt)}
                </span>
                <span className="min-w-0 flex-1 text-sm text-ink">
                  <span className="font-medium">{e.user?.fullName ?? 'System'}</span>
                  {e.user && (
                    <span className="text-subtle">
                      {' '}
                      · {ROLE_LABEL[e.user.role as Role] ?? e.user.role}
                    </span>
                  )}
                  <span className="block text-[13px] text-subtle">{actionWords(e.action)}</span>
                </span>
                {entryLink(e) && (
                  <Link
                    to={entryLink(e)!}
                    aria-label={`Open: ${actionWords(e.action)}`}
                    className={rowAction}
                  >
                    Open
                  </Link>
                )}
              </li>
            ))}
          </ul>
          {pages > 1 && (
            <div className="flex items-center justify-between gap-3 px-2 pt-3 text-[13px] text-subtle">
              <button
                type="button"
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
                className={outlineButton}
              >
                Newer
              </button>
              <span>
                Page {page} of {pages}
              </span>
              <button
                type="button"
                disabled={page >= pages}
                onClick={() => setPage(page + 1)}
                className={outlineButton}
              >
                Older
              </button>
            </div>
          )}
        </Panel>
      )}
    </>
  );
}
