import { useLayoutEffect, useSyncExternalStore } from 'react';
import { readSaved, writeSaved } from '@/lib/storage';

type Theme = 'light' | 'dark';

const KEY = 'ocula-theme';
const listeners = new Set<() => void>();
// Kept in memory too, so the switch still works for this visit when storage is blocked.
let chosen: Theme | null = null;

// The saved choice, or else the computer's own light/dark setting. Storage can be blocked
// (private windows), so a failure there just means "nothing saved".
export function readTheme(): Theme {
  const saved = readSaved(KEY);
  if (saved === 'light' || saved === 'dark') return saved;
  if (chosen) return chosen;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function setTheme(theme: Theme) {
  if (!writeSaved(KEY, theme)) {
    // Not saved, but it still changes for this visit. Storage that reads but will not write (old
    // Safari private mode) would keep the old choice, so that is removed.
    chosen = theme;
    writeSaved(KEY, null);
  }
  listeners.forEach((listener) => listener());
}

// Also follows the computer's light/dark setting while nothing is saved.
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  const system = window.matchMedia?.('(prefers-color-scheme: dark)');
  system?.addEventListener?.('change', listener);
  return () => {
    listeners.delete(listener);
    system?.removeEventListener?.('change', listener);
  };
};

// [current theme, setter]. Every component using it updates together.
export const useTheme = () =>
  [useSyncExternalStore(subscribe, readTheme, () => 'light'), setTheme] as const;

// Call once inside the app shell (and the crash page that replaces it). The dark class sits on
// <html> only while one of them is on screen, so the login and register pages always stay light.
export function useApplyTheme() {
  const [theme] = useTheme();
  useLayoutEffect(() => {
    const root = document.documentElement;
    const apply = () => root.classList.toggle('dark', theme === 'dark');
    // Paper and PDFs always print light: dark mode is switched off just while printing.
    const light = () => root.classList.remove('dark');
    apply();
    window.addEventListener('beforeprint', light);
    window.addEventListener('afterprint', apply);
    return () => {
      window.removeEventListener('beforeprint', light);
      window.removeEventListener('afterprint', apply);
      root.classList.remove('dark');
    };
  }, [theme]);
}
