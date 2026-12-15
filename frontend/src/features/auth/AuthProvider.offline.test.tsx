import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { useAuth, type AuthContextValue } from '@/features/auth/authContext';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function mount() {
  let auth!: AuthContextValue;
  function Probe() {
    auth = useAuth();
    return null;
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return () => auth;
}

describe('AuthProvider when the server cannot be reached', () => {
  it('keeps the saved session and says the server is unavailable, instead of signing out', async () => {
    // fetch rejects the way it does offline.
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    localStorage.setItem('ocula.login.u1', 'still-good');
    localStorage.setItem('ocula.lastLogin', 'u1');
    const auth = mount();
    await waitFor(() => expect(auth().isLoading).toBe(false));

    expect(auth().user).toBeNull();
    expect(auth().unavailable).toBe(true);
    expect(localStorage.getItem('ocula.login.u1')).toBe('still-good');
  });

  it('keeps the saved session on a server error too (not only on being offline)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('Bad gateway', { status: 502 })),
    );
    localStorage.setItem('ocula.login.u1', 'still-good');
    localStorage.setItem('ocula.lastLogin', 'u1');
    const auth = mount();
    await waitFor(() => expect(auth().isLoading).toBe(false));

    expect(auth().unavailable).toBe(true);
    expect(localStorage.getItem('ocula.login.u1')).toBe('still-good');
  });

  it('does not hang when the browser blocks storage', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    const auth = mount();
    await waitFor(() => expect(auth().isLoading).toBe(false));

    expect(auth().user).toBeNull();
    expect(auth().unavailable).toBe(false);
  });

  it('forgets the outage once the user signs in, so a later sign-out shows login, not a retry', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    localStorage.setItem('ocula.login.u1', 'still-good');
    localStorage.setItem('ocula.lastLogin', 'u1');
    const auth = mount();
    await waitFor(() => expect(auth().unavailable).toBe(true));

    const user = { id: 'u1', fullName: 'Sam', role: 'staff', branches: [] };
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ accessToken: 'a', refreshToken: 'r', expiresIn: 900, user }),
          ),
      ),
    );
    await act(() => auth().login({ identifier: 'sam', password: 'pw', portal: 'clinic' }));

    expect(auth().unavailable).toBe(false);
  });

  it('keeps the session when /auth/me says 401 but the refresh hits a server error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.endsWith('/auth/refresh')
          ? new Response('Service unavailable', { status: 503 })
          : new Response(JSON.stringify({ error: { code: 'unauthorized', message: 'x' } }), {
              status: 401,
            }),
      ),
    );
    localStorage.setItem('ocula.login.u1', 'still-good');
    localStorage.setItem('ocula.lastLogin', 'u1');
    const auth = mount();
    await waitFor(() => expect(auth().isLoading).toBe(false));

    expect(auth().unavailable).toBe(true);
    expect(localStorage.getItem('ocula.login.u1')).toBe('still-good');
  });
});

describe('AuthProvider when the user signs out while a refresh is on its way', () => {
  it('does not bring the session back when the late refresh answers', async () => {
    let answer!: (r: Response) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.endsWith('/auth/refresh'))
          return new Promise<Response>((resolve) => {
            answer = resolve;
          });
        if (url.endsWith('/auth/logout'))
          return Promise.resolve(new Response(null, { status: 204 }));
        return Promise.resolve(
          new Response(JSON.stringify({ error: { code: 'unauthorized', message: 'x' } }), {
            status: 401,
          }),
        );
      }),
    );
    localStorage.setItem('ocula.login.u1', 'old');
    localStorage.setItem('ocula.lastLogin', 'u1');
    const auth = mount();
    await waitFor(() => expect(answer).toBeTypeOf('function'));

    await act(() => auth().logout());
    answer(
      new Response(JSON.stringify({ accessToken: 'a', refreshToken: 'new', expiresIn: 900 }), {
        status: 200,
      }),
    );
    await waitFor(() => expect(auth().isLoading).toBe(false));

    expect(localStorage.getItem('ocula.login.u1')).toBeNull();
    expect(auth().user).toBeNull();
  });
});
