// Shown when a request never reached the server, on any screen.
export const NETWORK_ERROR =
  "You're offline or the server can't be reached. Check your connection and try again.";
// Shown when the server refuses the signed-in account (403): trying again never helps.
export const NO_ACCESS = "Your account can't open this. Ask the clinic admin if you need access.";
// Shown for anything else that goes wrong outside the server's own answer (a bug, a broken reply).
export const UNEXPECTED_ERROR = 'Something went wrong. Please try again.';

interface ApiErrorBody {
  error: { code: string; message: string; fields?: Record<string, string> };
}

export class ApiError extends Error {
  status: number;
  code: string;
  fields?: Record<string, string>;
  retryAfter?: number; // seconds, from the Retry-After header

  constructor(
    status: number,
    code: string,
    message: string,
    fields?: Record<string, string>,
    retryAfter?: number,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.retryAfter = retryAfter;
  }
}

// The one rule for what to tell the person when something failed: the account may not do this (403
// forbidden); the server's own message for any other answer (slot_taken, booking_disabled…);
// offline when there was no answer at all (null: the session could not be restored); anything else
// is a bug.
export const errorMessage = (e: unknown): string =>
  e instanceof ApiError
    ? e.code === 'forbidden'
      ? NO_ACCESS
      : e.message
    : e == null
      ? NETWORK_ERROR
      : UNEXPECTED_ERROR;

// The server's reason for each refused field (422 fields), by field name; none for any other error.
export const fieldErrors = (e: unknown): Record<string, string> =>
  (e instanceof ApiError && e.fields) || {};

interface AuthHooks {
  getAccessToken: () => string | null;
  // Refreshes the session and returns the new access token, or null if it could not.
  refresh: () => Promise<string | null>;
}

let hooks: AuthHooks = { getAccessToken: () => null, refresh: async () => null };

export const configureClient = (next: AuthHooks) => {
  hooks = next;
};

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  // false for endpoints that must not send a token or trigger a refresh (login, refresh, ...)
  auth?: boolean;
}

// The fake server (src/mocks) answers instead of the real API: dev only, VITE_USE_MOCKS=true.
export const mocksOn = () => import.meta.env.DEV && import.meta.env.VITE_USE_MOCKS === 'true';

// Full address of an API path, e.g. apiUrl('/branches').
// VITE_API_URL is the backend address without /api; empty means same origin.
// A trailing slash or /api is stripped, so a mistyped value cannot produce /api/api/...
// It is read on every call (not once at load) so tests can change it.
// With the fake server on, requests stay on this origin: one the fake server misses (a page
// reloading after a code change) must not reach the real API with a fake token, which answers 401
// and signs the user out.
export function apiUrl(path: string): string {
  const base = mocksOn()
    ? ''
    : (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '').replace(/\/api$/, '');
  return `${base}/api${path}`;
}

export async function api<T>(
  path: string,
  { method = 'GET', body, auth = true }: RequestOptions = {},
): Promise<T> {
  // A request that never reached the server becomes status 0, so screens can say "offline" for this
  // case only, and never for a bug.
  const send = (token: string | null) =>
    fetch(apiUrl(path), {
      method,
      headers: {
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }).catch(() => {
      throw new ApiError(0, 'network_error', NETWORK_ERROR);
    });

  let res = await send(auth ? hooks.getAccessToken() : null);

  if (res.status === 401 && auth) {
    const token = await hooks.refresh();
    if (token) res = await send(token);
  }

  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as ApiErrorBody | null;
    throw new ApiError(
      res.status,
      data?.error?.code ?? 'unknown_error',
      data?.error?.message ?? UNEXPECTED_ERROR,
      data?.error?.fields,
      Number(res.headers.get('Retry-After')) || undefined,
    );
  }

  return (res.status === 204 ? undefined : await res.json()) as T;
}
