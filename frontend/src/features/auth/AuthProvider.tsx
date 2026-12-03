import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as authApi from '@/api/auth';
import { ApiError, configureClient } from '@/api/client';
import { AuthContext, type AuthContextValue } from '@/features/auth/auth-context';
import type { AuthResponse, AuthTokens, AuthUser } from '@/types/auth';

const REFRESH_KEY = 'ocula.refreshToken';

// The saved refresh token. Storage can be blocked (private windows, site data switched off), so
// every access is guarded and the token is also kept in memory: the session then lasts for this
// visit instead of the sign-in failing.
let memoryToken: string | null = null;
const readRefresh = (): string | null => {
  try {
    // Saving can fail while reading works (storage full): fall back to the copy in memory.
    return localStorage.getItem(REFRESH_KEY) ?? memoryToken;
  } catch {
    return memoryToken;
  }
};
const writeRefresh = (token: string) => {
  memoryToken = token;
  try {
    localStorage.setItem(REFRESH_KEY, token);
  } catch {
    // kept in memory only
  }
};
const clearRefresh = () => {
  memoryToken = null;
  try {
    localStorage.removeItem(REFRESH_KEY);
  } catch {
    // nothing saved to remove
  }
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const queryClient = useQueryClient();
  const accessToken = useRef<string | null>(null);
  // Refresh tokens are one-time use, so concurrent 401s must share a single refresh call.
  const refreshing = useRef<Promise<string | null> | null>(null);
  // Bumped on every sign-in and sign-out, so a refresh that answers afterwards is ignored instead
  // of bringing back a session the user just ended (or ending one they just started).
  const session = useRef(0);

  const saveTokens = useCallback((t: AuthTokens) => {
    accessToken.current = t.accessToken;
    writeRefresh(t.refreshToken);
  }, []);

  const clearSession = useCallback(() => {
    session.current += 1;
    accessToken.current = null;
    clearRefresh();
    setUser(null);
    // Forget cached server data so the next person to sign in never sees this user's rows.
    queryClient.clear();
  }, [queryClient]);

  const refreshSession = useCallback(() => {
    const run = async () => {
      // Read inside the lock: another tab may have just swapped the token for a new one.
      const stored = readRefresh();
      if (!stored) return null;
      const started = session.current;
      try {
        const tokens = await authApi.refresh(stored);
        if (session.current !== started) return null;
        saveTokens(tokens);
        return tokens.accessToken;
      } catch (e) {
        // Only a rejected token ends the session; offline or 5xx keeps it for the next try.
        if (session.current === started && e instanceof ApiError && e.status === 401) {
          clearSession();
        }
        return null;
      }
    };
    // Refresh tokens work once, and every open tab shares the saved one: one tab refreshes at a
    // time, or two tabs reuse a token and the server signs the user out everywhere.
    // shortcut: without navigator.locks (Safari before 15.4) the refresh runs unlocked, so two tabs
    // can still reuse one token; add a localStorage-based lock if those browsers must be supported.
    refreshing.current ??= (
      navigator.locks ? navigator.locks.request(REFRESH_KEY, run) : run()
    ).finally(() => {
      refreshing.current = null;
    });
    return refreshing.current;
  }, [saveTokens, clearSession]);

  // Signing out in another tab removes the saved token: sign this tab out too, so a shared front-desk
  // computer is not left signed in. (The browser only tells the other tabs, never the one that
  // removed it.)
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      // key null: all saved data was cleared at once.
      if (e.key === null || (e.key === REFRESH_KEY && e.newValue === null)) clearSession();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [clearSession]);

  // Restore the session: /auth/me 401s with no access token, which triggers the refresh hook.
  useEffect(() => {
    configureClient({ getAccessToken: () => accessToken.current, refresh: refreshSession });
    let cancelled = false;
    // Only a 401 means "signed out". Offline or a server error keeps the saved session and says so.
    const restore = readRefresh()
      ? authApi.me().then(
          (u) => ({ user: u, down: false }),
          // A 401 with the token still saved means the refresh itself failed (offline or a server
          // error), not that the user is signed out.
          (e: unknown) => ({
            user: null,
            down: !(e instanceof ApiError && e.status === 401) || readRefresh() !== null,
          }),
        )
      : Promise.resolve({ user: null, down: false });
    restore.then(({ user: u, down }) => {
      if (cancelled) return;
      setUser(u);
      setUnavailable(down);
      setIsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [refreshSession, attempt]);

  const start = useCallback(
    (res: AuthResponse) => {
      session.current += 1;
      saveTokens(res);
      setUser(res.user);
      // The server just answered, so an outage from page load is over.
      setUnavailable(false);
      return res.user;
    },
    [saveTokens],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      unavailable,
      retry: () => {
        setIsLoading(true);
        setAttempt((n) => n + 1);
      },
      login: async (data) => start(await authApi.login(data)),
      register: async (data) => start(await authApi.register(data)),
      logout: async () => {
        const stored = readRefresh();
        clearSession();
        if (stored) await authApi.logout(stored).catch(() => undefined);
      },
      // The change-password call returns no user, and this flag is the only thing it changes.
      passwordChanged: () => setUser((u) => u && { ...u, mustChangePassword: false }),
    }),
    [user, isLoading, unavailable, start, clearSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
