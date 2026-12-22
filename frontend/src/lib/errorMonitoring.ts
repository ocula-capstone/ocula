import type { ErrorEvent } from '@sentry/react';

// Sentry loads only when a DSN is set at build time, in its own chunk: unset (tests, dev, forks)
// means it is off and never downloaded.
let capture: Promise<(error: unknown) => unknown> | undefined;

// A URL without its query string, and with patient codes (P-001007) and record UUIDs as :id.
const noQuery = (url: unknown) =>
  typeof url === 'string'
    ? url
        .split(/[?#]/)[0]
        .replace(/\/p-\d+(?=\/|$)/gi, '/:id')
        .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
    : url;
// Contexts kept: what the SDK reports about the device, never values the app attached.
const CONTEXT_KEYS = ['browser', 'os', 'device'];
// Breadcrumb fields kept: where a request or page went and how it ended, never what it carried.
const CRUMB_KEYS = ['method', 'url', 'status_code', 'from', 'to'];

// Data Privacy Act: no patient names, phones or typed details leave the browser. Bodies, query
// strings, record ids in URLs, cookies, logged values, extras, click and console text, and every
// user field but the role are removed. Exception text stays: the server's errors never name a patient.
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  const { request, user, breadcrumbs, contexts } = event;
  const userAgent = request?.headers?.['User-Agent'];
  return {
    ...event,
    extra: undefined,
    transaction: noQuery(event.transaction) as string | undefined,
    contexts:
      contexts &&
      Object.fromEntries(CONTEXT_KEYS.filter((k) => k in contexts).map((k) => [k, contexts[k]])),
    request: request && {
      url: noQuery(request.url) as string | undefined,
      method: request.method,
      ...(userAgent && { headers: { 'User-Agent': userAgent } }),
    },
    user: user?.role ? { role: user.role } : undefined,
    breadcrumbs: breadcrumbs?.map(({ message, ...crumb }) => ({
      ...crumb,
      // Clicks name aria-labels ("Call Ana Reyes") and console lines log values: their text goes.
      ...(!/^(ui\.|console$)/.test(crumb.category ?? '') && { message }),
      data:
        crumb.data &&
        Object.fromEntries(
          CRUMB_KEYS.filter((key) => key in crumb.data!).map((key) => [
            key,
            noQuery(crumb.data![key]),
          ]),
        ),
    })),
  };
}

export function startErrorMonitoring() {
  const dsn = import.meta.env.VITE_SENTRY_DSN;
  if (!dsn) return;
  // Destructured so the build keeps only these two exports (and what they use) in the chunk.
  capture = import('@sentry/react').then(({ init, captureException }) => {
    init({
      dsn,
      environment: import.meta.env.VITE_SENTRY_ENV ?? import.meta.env.MODE,
      // SDK v11's replacement for sendDefaultPii: false; scrubEvent below still checks every event.
      dataCollection: {
        userInfo: false,
        cookies: false,
        httpHeaders: { request: { allow: ['User-Agent'] }, response: false },
        httpBodies: [],
        urlQueryParams: false,
      },
      tracesSampleRate: 0,
      beforeSend: scrubEvent,
    });
    return captureException;
  });
}

// For errors the app catches itself (the crash page), which Sentry's global handlers never see.
export function reportCrash(error: unknown) {
  void capture?.then((captureException) => captureException(error));
}
