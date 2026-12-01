import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { queryClient } from '@/app/query-client';
import { router } from '@/app/router';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { BranchProvider } from '@/features/branches/BranchProvider';
import './index.css';

async function enableMocking() {
  if (!import.meta.env.DEV || import.meta.env.VITE_USE_MOCKS !== 'true') return;
  const { worker } = await import('@/mocks/browser');
  await worker.start({ onUnhandledFrame: 'bypass' });
}

// The app starts even if the fake server fails to load (it then talks to the real API).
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
