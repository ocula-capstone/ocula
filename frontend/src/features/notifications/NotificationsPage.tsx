import { useNavigate } from 'react-router';
import { outlineButton } from '@/components/buttons';
import { EmptyState, ErrorState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { useAuth } from '@/features/auth/authContext';
import { useNotifications } from '@/features/notifications/useNotifications';
import { formatManilaTime, formatWeekday, manilaDayKey } from '@/lib/dates';
import { cn } from '@/lib/utils';
import type { Role } from '@/types/auth';
import type { Notice } from '@/types/clinic';

// Where tapping a notice goes, by its server type; null while it has no page (glasses ready waits for
// My orders, #28; staff notices for Renz). Checkup reminders go where patients book.
function noticeLink(type: string, role: Role): string | null {
  if (role !== 'patient') return null;
  return type.startsWith('appointment_') || type === 'recall_due' ? '/me/appointments' : null;
}

// Every role's notifications, newest first. Tapping one marks it read and opens its page, if it has
// one; "Mark all read" clears the bell.
export function NotificationsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { notices, isLoading, error, retry, markRead, markAllRead, isMarkingAll } =
    useNotifications();
  const unread = notices.filter((n) => !n.read).length;

  const open = (n: Notice) => {
    if (!n.read) markRead(n.id);
    const to = user && noticeLink(n.type, user.role);
    if (to) navigate(to);
  };

  return (
    <>
      <PageHeader
        title="Notifications"
        description={unread > 0 ? `${unread} unread` : undefined}
        actions={
          unread > 0 && (
            <button
              type="button"
              onClick={markAllRead}
              disabled={isMarkingAll}
              className={outlineButton}
            >
              Mark all read
            </button>
          )
        }
      />
      {error ? (
        <ErrorState error={error} onRetry={retry} />
      ) : isLoading ? (
        <p className="text-sm text-subtle">Loading notifications…</p>
      ) : notices.length === 0 ? (
        <EmptyState
          title="No notifications"
          description="Updates about your visits and orders will show here."
        />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          {notices.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                onClick={() => open(n)}
                className="flex w-full gap-3 px-4 py-3.5 text-left outline-none hover:bg-page focus-visible:ring-2 focus-visible:ring-brand-link focus-visible:ring-inset"
              >
                <span
                  aria-hidden
                  className={cn('mt-1.5 size-2 shrink-0 rounded-full', !n.read && 'bg-danger')}
                />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className={cn('text-sm text-ink', !n.read && 'font-semibold')}>
                      {!n.read && <span className="sr-only">Unread: </span>}
                      {n.title}
                    </span>
                    <span className="text-xs text-subtle">
                      {formatWeekday(manilaDayKey(n.at))} · {formatManilaTime(n.at)}
                    </span>
                  </span>
                  <span className="mt-0.5 block text-[13px] text-subtle">{n.body}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
