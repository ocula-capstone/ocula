import { useId, type ReactNode } from 'react';
import type { LoadState } from '@/lib/useRefresh';
import { cn } from '@/lib/utils';
import { Inbox, CircleAlert } from 'lucide-react';
import { ApiError, errorMessage } from '@/api/client';
import { outlineButton } from '@/components/buttons';

// A white card with a title, an optional count and an optional link such as "View all".
export function Panel({
  title,
  count,
  note,
  action,
  className,
  children,
}: {
  title: string;
  count?: number;
  // Plain text after the title, e.g. "3 waiting".
  note?: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className={cn('rounded-2xl border border-line bg-surface p-4 lg:p-5', className)}
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 id={titleId} className="text-base font-semibold text-ink">
          {title}
          {count !== undefined && <span className="ml-2 font-normal text-subtle">{count}</span>}
          {note && <span className="font-normal text-subtle"> · {note}</span>}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

// What a panel shows when it has nothing to list, e.g. "No visits today".
export function PanelEmpty({ children }: { children: ReactNode }) {
  return <p className="px-2 py-3 text-sm text-subtle">{children}</p>;
}

// A panel's list once its data is in; until then "Loading…", or the error with Try again, so a
// failed list never reads as an empty one.
export function PanelData({
  isLoading,
  error,
  retry,
  children,
}: LoadState & { children: ReactNode }) {
  if (error) return <ErrorState error={error} onRetry={retry} />;
  if (isLoading) return <Loading className="px-2 py-3" />;
  return children;
}

// "Nothing here yet", with a line on what to do next and, when there is one, the action to take.
export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-line bg-surface px-6 py-12 text-center">
      <Inbox aria-hidden className="size-8 text-icon" strokeWidth={1.7} />
      <p className="font-semibold text-ink">{title}</p>
      {description && <p className="max-w-sm text-sm text-subtle">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

// A failed load, said by the one error rule (errorMessage). A 403 has no Try again: retrying never
// helps.
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const forbidden = error instanceof ApiError && error.status === 403;
  return (
    <div
      role="alert"
      className="flex flex-col items-start gap-3 rounded-xl border border-danger-line bg-danger-soft p-4 text-danger-ink"
    >
      <p className="flex items-start gap-2 text-sm font-medium">
        <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
        {errorMessage(error)}
      </p>
      {onRetry && !forbidden && (
        <button type="button" onClick={onRetry} className={outlineButton}>
          Try again
        </button>
      )}
    </div>
  );
}

// A short "Loading…" line while data is on its way, announced to screen readers as busy.
export function Loading({
  children = 'Loading…',
  className,
}: {
  children?: ReactNode;
  className?: string;
}) {
  return (
    <p role="status" aria-busy className={cn('text-sm text-subtle', className)}>
      {children}
    </p>
  );
}
