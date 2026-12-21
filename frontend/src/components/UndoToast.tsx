import { CircleAlert, CircleCheck, X } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { currentToast, dismissUndo, subscribe } from '@/lib/undoToast';

// Shows the current message (see lib/undoToast.ts); AppShell mounts it once, so every toast in the
// app looks the same. A white card with a done mark (an alert mark for a failure) and a one-line message (as wide as it needs,
// cut with … only past the screen's edge): bottom right on a laptop, and centred above
// the patient bottom bar on a phone. `key` replays the entrance when a newer message replaces one.
export function UndoToastHost() {
  const toast = useSyncExternalStore(subscribe, currentToast, () => null);
  if (!toast) return null;
  return (
    <div
      key={toast.id}
      role="status"
      className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] left-1/2 z-60 flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-xl border border-line bg-surface py-3 pr-2 pl-4 text-sm text-ink shadow-lg duration-200 animate-in fade-in slide-in-from-bottom-2 motion-reduce:animate-none lg:right-6 lg:bottom-6 lg:left-auto lg:translate-x-0"
    >
      {toast.error ? (
        <CircleAlert aria-hidden className="size-5 shrink-0 text-danger-ink" strokeWidth={2} />
      ) : (
        <CircleCheck aria-hidden className="size-5 shrink-0 text-success" strokeWidth={2} />
      )}
      <p title={toast.message} className="min-w-0 flex-1 truncate font-medium">
        {toast.message}
      </p>
      {toast.undo && (
        <button
          type="button"
          onClick={() => {
            toast.undo?.();
            dismissUndo();
          }}
          className="min-h-9 shrink-0 rounded-lg px-2.5 font-semibold text-brand-link outline-none hover:bg-page focus-visible:ring-2 focus-visible:ring-brand-link"
        >
          Undo
        </button>
      )}
      <button
        type="button"
        aria-label="Dismiss"
        onClick={dismissUndo}
        className="grid size-9 shrink-0 place-items-center rounded-lg text-subtle outline-none hover:bg-page hover:text-ink focus-visible:ring-2 focus-visible:ring-brand-link"
      >
        <X aria-hidden className="size-4" />
      </button>
    </div>
  );
}
