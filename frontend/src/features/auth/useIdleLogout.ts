import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { CLINIC_LOGIN, useAuth } from '@/features/auth/authContext';
import { readSaved, writeSaved } from '@/lib/storage';

// Signs clinic staff, doctors and the admin out after 30 minutes without a click, key, scroll or
// touch (shared clinic computers); patients never. The last activity is kept in storage, so working
// in one tab keeps the others signed in. The login page then says why.
export const IDLE_MS = 30 * 60_000;
const KEY = 'ocula.lastActivity';
const EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;

export function useIdleLogout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  useEffect(() => {
    if (!user || user.role === 'patient') return;
    let seen = Date.now();
    writeSaved(KEY, String(seen));
    // Written at most every 15 s: a scroll fires many events.
    const touch = () => {
      const now = Date.now();
      if (now - seen < 15_000) return;
      seen = now;
      writeSaved(KEY, String(now));
    };
    EVENTS.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const check = setInterval(() => {
      const last = Math.max(seen, Number(readSaved(KEY)) || 0);
      if (Date.now() - last < IDLE_MS) return;
      clearInterval(check);
      void logout();
      navigate(CLINIC_LOGIN, { replace: true, state: { idle: true } });
    }, 30_000);
    return () => {
      EVENTS.forEach((e) => window.removeEventListener(e, touch));
      clearInterval(check);
    };
  }, [user, logout, navigate]);
}

// The login page was opened by an idle sign-out.
export const signedOutIdle = (state: unknown) =>
  (state as { idle?: boolean } | null)?.idle === true;
