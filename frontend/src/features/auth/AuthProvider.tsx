import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as authApi from '@/api/auth';
import { ApiError, configureClient } from '@/api/client';
import { AuthContext, type AuthContextValue } from '@/features/auth/authContext';
import {
  endsThisLogin,
  forgetLogin,
  leaveLogin,
  readDeviceToken,
  readLogin,
  saveDeviceToken,
  saveLogin,
  withLoginLock,
} from '@/features/auth/savedLogin';
import type { AuthResponse, AuthTokens, AuthUser } from '@/types/auth';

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
  // What was typed at sign-in while the emailed code is asked, to keep "remember this device" by it.
  const pendingLogin = useRef('');

  // `account` is known at sign-in; a refresh keeps the tab's own account.
  const saveTokens = useCallback((t: AuthTokens, account?: string) => {
    accessToken.current = t.accessToken;
    saveLogin(t.refreshToken, account);
  }, []);

  const clearSession = useCallback(() => {
    session.current += 1;
    accessToken.current = null;
    forgetLogin();
    setUser(null);
    // Forget cached server data so the next person to sign in never sees this user's rows.
    queryClient.clear();
  }, [queryClient]);

  const refreshSession = useCallback(() => {
    const run = async () => {
      // Read inside the lock: another tab may have just swapped the token for a new one.
      const stored = readLogin();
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
    // Every tab on the same account shares the saved token, so one tab refreshes at a time (and an
    // update's reload waits, see main.tsx). Tabs on different accounts hold different locks.
    refreshing.current ??= withLoginLock(run).finally(() => {
      refreshing.current = null;
    });
    return refreshing.current;
  }, [saveTokens, clearSession]);

  // Signing out in another tab on the same account removes its saved token: sign this tab out too,
  // so a shared front-desk computer is not left signed in. Other accounts' tabs are not affected.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (endsThisLogin(e)) clearSession();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [clearSession]);

  // Restore the session: /auth/me 401s with no access token, which triggers the refresh hook.
  useEffect(() => {
    configureClient({ getAccessToken: () => accessToken.current, refresh: refreshSession });
    let cancelled = false;
    // Only a 401 means "signed out". Offline or a server error keeps the saved session and says so.
    const restore = readLogin()
      ? authApi.me().then(
          (u) => ({ user: u, down: false }),
          // A 401 with the token still saved means the refresh itself failed (offline or a server
          // error), not that the user is signed out.
          (e: unknown) => ({
            user: null,
            down: !(e instanceof ApiError && e.status === 401) || readLogin() !== null,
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
      saveTokens(res, res.user.id);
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
      login: async (data) => {
        const res = await authApi.login({ ...data, deviceToken: readDeviceToken(data.identifier) });
        if (!authApi.isCodeStep(res)) return start(res);
        pendingLogin.current = data.identifier;
        return res;
      },
      verifyLogin: async (data) => {
        const res = await authApi.verifyLogin(data);
        if (res.deviceToken) saveDeviceToken(pendingLogin.current, res.deviceToken);
        return start(res);
      },
      register: async (data) => start(await authApi.register(data)),
      logout: async () => {
        const stored = readLogin();
        clearSession();
        if (stored) await authApi.logout(stored).catch(() => undefined);
      },
      switchAccount: () => {
        session.current += 1;
        accessToken.current = null;
        leaveLogin();
        setUser(null);
        queryClient.clear();
      },
      // The change-password call returns no user, and this flag is the only thing it changes.
      passwordChanged: () => setUser((u) => u && { ...u, mustChangePassword: false }),
    }),
    [user, isLoading, unavailable, start, clearSession, queryClient],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
