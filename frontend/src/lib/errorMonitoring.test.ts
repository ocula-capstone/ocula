import type { ErrorEvent } from '@sentry/react';
import { expect, it } from 'vitest';
import { scrubEvent } from '@/lib/errorMonitoring';

it('strips request bodies, query strings, cookies and every user field but the role', () => {
  const event: ErrorEvent = {
    type: undefined,
    request: {
      url: 'https://ocula.test/staff/patients?search=Juan%20Cruz',
      method: 'POST',
      data: { fullName: 'Juan Cruz', phone: '09171234567' },
      query_string: 'search=Juan%20Cruz',
      cookies: { session: 'x' },
      headers: { 'User-Agent': 'Firefox', Referer: 'https://ocula.test/?phone=0917' },
    },
    user: { id: 'u-1', email: 'juan@x.test', username: 'Juan Cruz', role: 'staff' },
    breadcrumbs: [
      {
        category: 'fetch',
        data: { method: 'GET', url: '/api/patients?search=0917', status_code: 200 },
      },
      { category: 'navigation', data: { from: '/staff?q=Juan', to: '/staff/patients/p-1' } },
      { category: 'console', message: 'saved 0917', data: { arguments: [{ phone: '0917' }] } },
      // A click names the button's aria-label, which can hold a patient's name.
      { category: 'ui.click', message: 'button[aria-label="Call Juan Cruz"]' },
    ],
  };

  const scrubbed = scrubEvent(event);

  expect(scrubbed.request).toEqual({
    url: 'https://ocula.test/staff/patients',
    method: 'POST',
    headers: { 'User-Agent': 'Firefox' },
  });
  expect(scrubbed.user).toEqual({ role: 'staff' });
  expect(scrubbed.breadcrumbs).toEqual([
    { category: 'fetch', data: { method: 'GET', url: '/api/patients', status_code: 200 } },
    { category: 'navigation', data: { from: '/staff', to: '/staff/patients/p-1' } },
    { category: 'console', data: {} },
    { category: 'ui.click' },
  ]);
  expect(JSON.stringify(scrubbed)).not.toMatch(/Juan|0917|juan@/);
});

it('drops the user entirely when there is no role', () => {
  expect(scrubEvent({ type: undefined, user: { email: 'a@b.test' } }).user).toBeUndefined();
});
