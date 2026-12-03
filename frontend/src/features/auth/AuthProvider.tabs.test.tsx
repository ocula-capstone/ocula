import { act, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AuthContextValue } from '@/features/auth/auth-context';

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
  const { useAuth } = await import('@/features/auth/auth-context');
  const tab: { auth?: AuthContextValue } = {};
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
});

describe('AuthProvider with two tabs open', () => {
  it('keeps both tabs signed in when they refresh at the same moment', async () => {
    const server = fakeServer();
    vi.stubGlobal('fetch', server.fetch);
    vi.stubGlobal('navigator', { ...navigator, locks: fakeLocks() });
    localStorage.setItem('ocula.refreshToken', 't1');

    // Both tabs restore the session at once, so both need a refresh straight away.
    const first = await openTab();
    const second = await openTab();
    server.release();
    await waitFor(() => expect(first.auth?.isLoading).toBe(false));
    await waitFor(() => expect(second.auth?.isLoading).toBe(false));

    expect(first.auth?.user?.fullName).toBe('Sam Staff');
    expect(second.auth?.user?.fullName).toBe('Sam Staff');
    expect(localStorage.getItem('ocula.refreshToken')).toBe('t3');
  });

  it('signs a tab out when the user signs out in another tab', async () => {
    const server = fakeServer();
    vi.stubGlobal('fetch', server.fetch);
    localStorage.setItem('ocula.refreshToken', 't1');
    server.release();
    const tab = await openTab();
    await waitFor(() => expect(tab.auth?.user?.fullName).toBe('Sam Staff'));

    // Signing out in the other tab removes the saved token; the browser tells this tab.
    localStorage.removeItem('ocula.refreshToken');
    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', { key: 'ocula.refreshToken', newValue: null }),
      );
    });

    expect(tab.auth?.user).toBeNull();
  });
});
