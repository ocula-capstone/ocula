import { Inbox, CircleAlert } from 'lucide-react';
import { ApiError, NETWORK_ERROR, NO_ACCESS, UNEXPECTED_ERROR } from '@/api/client';
import { outlineButton } from '@/components/buttons';

// "Nothing here yet", with a line on what to do next.
export function EmptyState({ title, description }: { title: string; description?: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-line bg-surface px-6 py-12 text-center">
      <Inbox aria-hidden className="size-8 text-icon" strokeWidth={1.7} />
      <p className="font-semibold text-ink">{title}</p>
      {description && <p className="max-w-sm text-sm text-subtle">{description}</p>}
    </div>
  );
}

// A failed load: the server's message (or the offline one) for an API error; no error at all means the
// server could not be reached while restoring the session; anything else is a bug, not the network.
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const forbidden = error instanceof ApiError && error.status === 403;
  return (
    <div
      role="alert"
      className="flex flex-col items-start gap-3 rounded-xl border border-danger-line bg-danger-soft p-4 text-danger-ink"
    >
      <p className="flex items-start gap-2 text-sm font-medium">
        <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
        {forbidden
          ? NO_ACCESS
          : error instanceof ApiError
            ? error.message
            : error == null
              ? NETWORK_ERROR
              : UNEXPECTED_ERROR}
      </p>
      {onRetry && !forbidden && (
        <button type="button" onClick={onRetry} className={outlineButton}>
          Try again
        </button>
      )}
    </div>
  );
}
