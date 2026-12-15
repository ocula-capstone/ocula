import { setupWorker } from 'msw/browser';
import { forgetMockData, handlers, saveMockData } from './handlers';

export const worker = setupWorker(...handlers);

// New orders, job orders and stock survive a reload, and every tab sees the others' changes. Only
// a change is saved: a read must not write back a copy another tab has since changed.
worker.events.on('response:mocked', ({ request }) => {
  if (request.method !== 'GET') saveMockData();
});
window.addEventListener('storage', (e) => {
  if (e.key?.startsWith('ocula.mock.')) forgetMockData();
});
