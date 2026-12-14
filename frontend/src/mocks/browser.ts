import { setupWorker } from 'msw/browser';
import { forgetMockData, handlers, saveMockData } from './handlers';

export const worker = setupWorker(...handlers);

// New orders, job orders and stock survive a reload, and every tab sees the others' changes.
worker.events.on('response:mocked', saveMockData);
window.addEventListener('storage', (e) => {
  if (e.key?.startsWith('ocula.mock.')) forgetMockData();
});
