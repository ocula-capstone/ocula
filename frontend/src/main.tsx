import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { queryClient } from '@/lib/useRefresh';
import { router } from '@/app/router';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { mocksOn } from '@/api/client';
import { withLoginLock } from '@/features/auth/savedLogin';
import { BranchProvider } from '@/features/branches/BranchProvider';
import { startErrorMonitoring } from '@/lib/errorMonitoring';
import { reloadAllowed } from '@/lib/storage';
import { registerSW } from 'virtual:pwa-register';
import { z } from 'zod';
import './index.css';

// The CSP (vercel.json) blocks eval: stop zod probing new Function(), which logs a violation.
z.config({ jitless: true });

startErrorMonitoring();

// A new version reloads the page, but never in the middle of renewing the sign-in (a new version
// usually arrives as the app opens, which is when it renews): the reload would lose the new refresh
// token and sign the user out. The lock is kept until the page goes; 10 s in case it never does.
const reload = () =>
  void withLoginLock(() => {
    window.location.reload();
    return new Promise((resolve) => setTimeout(resolve, 10_000));
  });
registerSW({ onNeedReload: reload });

// A tab opened before a deploy asks for page files the deploy removed: reload onto the new version,
// once; if the file is still missing the error goes on to the crash page.
window.addEventListener('vite:preloadError', () => {
  if (reloadAllowed()) reload();
});

async function enableMocking() {
  // The inline DEV check lets the build drop the fake server, so it never ships or gets precached.
  if (!import.meta.env.DEV || !mocksOn()) return;
  const [{ setupWorker }, { forgetMockData, handlers, saveMockData }] = await Promise.all([
    import('msw/browser'),
    import('@/mocks/handlers'),
  ]);
  const worker = setupWorker(...handlers);
  // Orders, stock and visits (SAVED in handlers) survive a reload, and tabs see each other's. Only
  // a change is saved: a read must not write back a copy another tab has since changed.
  worker.events.on('response:mocked', ({ request }) => {
    if (request.method !== 'GET') saveMockData();
  });
  window.addEventListener('storage', (e) => {
    if (!e.key?.startsWith('ocula.mock.')) return;
    forgetMockData();
    // Show another tab's change here without a reload.
    void queryClient.invalidateQueries();
  });
  await worker.start({ onUnhandledFrame: 'bypass' });
}

// The app starts even if the fake server fails to load; its requests then get "not found" from the
// dev server (they stay on this origin, see apiUrl), never the real API.
enableMocking()
  .catch((error: unknown) => console.error('Mock server did not start:', error))
  .then(() => {
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            {/* Outside the router on purpose: BranchProvider must not use router hooks. */}
            <BranchProvider>
              <RouterProvider router={router} />
            </BranchProvider>
          </AuthProvider>
        </QueryClientProvider>
      </StrictMode>,
    );
  });
