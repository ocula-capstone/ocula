import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { configureClient } from '@/api/client';
import { handlers, resetMockData } from '@/mocks/handlers';

// Runs the dev fake server (src/mocks/handlers.ts) for one test file, signed in as `userId`, so a
// screen goes through the real API code: its api/ module, its query hooks and the same answers the
// fake server gives in dev. Call it once at the top of the file.
export function startFakeServer(userId = 'u-staff') {
  const server = setupServer(...handlers);
  beforeAll(() => {
    server.listen({ onUnhandledFrame: 'error' });
    configureClient({ getAccessToken: () => `access-${userId}`, refresh: async () => null });
  });
  afterEach(() => {
    server.resetHandlers();
    resetMockData();
  });
  afterAll(() => server.close());
  return server;
}
