import { useEffect } from 'react';
import { Link, useRouteError } from 'react-router';
import { outlineButton, primaryButton } from '@/components/buttons';
import { EmptyState } from '@/components/EmptyState';
import { reportCrash } from '@/lib/errorMonitoring';
import { useApplyTheme } from '@/lib/theme';

// A page that crashed while rendering: a plain apology and a way out, never the error itself.
export function CrashPage() {
  const error = useRouteError();
  useEffect(() => reportCrash(error), [error]);
  // Shown in place of the shell, which is what applies dark mode, so it applies it itself.
  useApplyTheme();
  return (
    <main
      aria-label="Something went wrong"
      className="grid min-h-screen place-items-center bg-page p-4"
    >
      <h1 className="sr-only">Something went wrong</h1>
      <EmptyState
        title="Something went wrong"
        description="Reload the page to try again. If it keeps happening, tell the clinic."
        action={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className={primaryButton}
            >
              Reload
            </button>
            <Link to="/" className={outlineButton}>
              Go to home
            </Link>
          </div>
        }
      />
    </main>
  );
}
