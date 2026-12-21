import { Inbox, CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { ApiError, errorMessage } from '@/api/client';
import { outlineButton } from '@/components/buttons';
import { cn } from '@/lib/utils';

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
