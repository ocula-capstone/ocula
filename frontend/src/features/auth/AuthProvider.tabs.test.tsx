import { act, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AuthContextValue } from '@/features/auth/authContext';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// A server like the real one: every refresh token works once, and reusing one ends the session.
// `release` lets the held refreshes through, so both tabs are mid-refresh at the same moment.
function fakeServer() {
  let live = new Set(['t1']);
  let next = 1;
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/auth/refresh')) {
      await gate;
      const { refreshToken } = JSON.parse(String(init?.body)) as { refreshToken: string };
      if (!live.has(refreshToken)) {
        live = new Set(); // reuse: the whole session family is logged out
        return json({ error: { code: 'invalid_refresh_token', message: 'Reused' } }, 401);
      }
      live.delete(refreshToken);
      next += 1;
      live.add(`t${next}`);
      return json({ accessToken: `a${next}`, refreshToken: `t${next}` });
    }
    const signedIn = new Headers(init?.headers).get('Authorization');
    return signedIn
      ? json({ id: 'u1', fullName: 'Sam Staff', role: 'staff', branches: [] })
      : json({ error: { code: 'unauthorized', message: 'No token' } }, 401);
  });
  return { fetch, release };
}

// The browser's Web Locks, enough for the test: one holder of a name at a time, in order.
function fakeLocks() {
  const tails = new Map<string, Promise<unknown>>();
  return {
    request: (name: string, run: () => Promise<unknown>) => {
      const result = (tails.get(name) ?? Promise.resolve()).then(run);
      tails.set(
        name,
        result.catch(() => undefined),
      );
      return result;
    },
  };
}

// A real tab loads its own copy of the app, so each tab here gets fresh modules (its own API client
// and React) and shares only the browser's localStorage and network with the other tab.
async function openTab() {
  vi.resetModules();
  const { createElement } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { act } = await import('react');
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
  const { AuthProvider } = await import('@/features/auth/AuthProvider');
  const { useAuth } = await import('@/features/auth/authContext');
  const { api } = await import('@/api/client');
  const tab: { auth?: AuthContextValue; api: typeof api } = { api };
  function Probe() {
    tab.auth = useAuth();
    return null;
  }
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => {
    root.render(
      createElement(
        QueryClientProvider,
        { client: new QueryClient() },
        createElement(AuthProvider, null, createElement(Probe)),
      ),
    );
  });
  return tab;
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

describe('AuthProvider with two tabs open', () => {
  it('keeps both tabs signed in when they refresh at the same moment', async () => {
    const server = fakeServer();
    vi.stubGlobal('fetch', server.fetch);
    vi.stubGlobal('navigator', { ...navigator, locks: fakeLocks() });
    localStorage.setItem('ocula.login.u1', 't1');
    localStorage.setItem('ocula.lastLogin', 'u1');

    // Both tabs restore the session at once, so both need a refresh straight away.
    const first = await openTab();
    const second = await openTab();
    server.release();
    await waitFor(() => expect(first.auth?.isLoading).toBe(false));
    await waitFor(() => expect(second.auth?.isLoading).toBe(false));

    expect(first.auth?.user?.fullName).toBe('Sam Staff');
    expect(second.auth?.user?.fullName).toBe('Sam Staff');
    expect(localStorage.getItem('ocula.login.u1')).toBe('t3');
  });

  it('signs a tab out when the user signs out in another tab', async () => {
    const server = fakeServer();
    vi.stubGlobal('fetch', server.fetch);
    localStorage.setItem('ocula.login.u1', 't1');
    localStorage.setItem('ocula.lastLogin', 'u1');
    server.release();
    const tab = await openTab();
    await waitFor(() => expect(tab.auth?.user?.fullName).toBe('Sam Staff'));

    // Signing out in the other tab removes the saved token; the browser tells this tab.
    localStorage.removeItem('ocula.login.u1');
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'ocula.login.u1', newValue: null }));
    });

    expect(tab.auth?.user).toBeNull();
  });

  it('keeps two different accounts in two tabs apart, sign-out included', async () => {
    // Tab A is staff (login t1); tab B signs in as a patient. Each access token names its account.
    let staffExpired = false;
    const users: Record<string, object> = {
      staff: { id: 'u1', fullName: 'Sam Staff', role: 'staff', branches: [] },
      patient: { id: 'u9', fullName: 'Pat Patient', role: 'patient', branches: [] },
    };
    const sent: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.endsWith('/auth/login')) {
          return json({ user: users.patient, accessToken: 'patient-1', refreshToken: 'p1' });
        }
        if (url.endsWith('/auth/refresh')) {
          const { refreshToken } = JSON.parse(String(init?.body)) as { refreshToken: string };
          const n = Number(refreshToken.slice(1)) + 1;
          const who = refreshToken.startsWith('t') ? 'staff' : 'patient';
          return json({ accessToken: `${who}-${n}`, refreshToken: `${refreshToken[0]}${n}` });
        }
        if (url.endsWith('/auth/logout')) return new Response(null, { status: 204 });
        const token = new Headers(init?.headers).get('Authorization')?.slice(7) ?? '';
        sent.push(`${url.split('/api')[1]} ${token}`);
        if (token.startsWith('staff') && staffExpired && token === 'staff-2') {
          return json({ error: { code: 'unauthorized', message: 'Expired' } }, 401);
        }
        const who = token.split('-')[0];
        return users[who] ? json(users[who]) : json({ error: { code: 'unauthorized' } }, 401);
      }),
    );
    localStorage.setItem('ocula.login.u1', 't1');
    localStorage.setItem('ocula.lastLogin', 'u1');
    const staffTab = await openTab();
    await waitFor(() => expect(staffTab.auth?.user?.fullName).toBe('Sam Staff'));

    // A new tab opens as the latest account (staff); "Sign in with another account" leaves it there
    // only, and the staff tab stays signed in.
    const patientTab = await openTab();
    await waitFor(() => expect(patientTab.auth?.user?.fullName).toBe('Sam Staff'));
    act(() => patientTab.auth!.switchAccount());
    expect(patientTab.auth?.user).toBeNull();
    expect(staffTab.auth?.user?.fullName).toBe('Sam Staff');
    await act(async () => {
      await patientTab.auth!.login({
        identifier: 'pat@ocula.test',
        password: 'password123',
        portal: 'patient',
      });
    });
    expect(patientTab.auth?.user?.fullName).toBe('Pat Patient');

    // The staff tab's access token runs out: it renews with its own login, never the patient's.
    staffExpired = true;
    await act(async () => {
      await staffTab.api('/patients');
    });
    expect(sent.at(-1)).toBe('/patients staff-4');
    expect(staffTab.auth?.user?.fullName).toBe('Sam Staff');

    // The patient signs out: only the patient's login ends.
    await act(async () => {
      await patientTab.auth!.logout();
    });
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'ocula.login.u9', newValue: null }));
    });
    expect(patientTab.auth?.user).toBeNull();
    expect(staffTab.auth?.user?.fullName).toBe('Sam Staff');
    expect(localStorage.getItem('ocula.login.u1')).toBe('t4');
  });
});
