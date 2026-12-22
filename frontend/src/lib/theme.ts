import {
  useLayoutEffect,
  useSyncExternalStore,
  useCallback,
  useEffect,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react';
import { readSaved, writeSaved } from '@/lib/storage';
import type { MouseEvent } from 'react';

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

// True while the screen matches a CSS media query, e.g. '(min-width: 768px)'.
function useMediaQuery(query: string) {
  // Stable per query, so React keeps one listener instead of re-subscribing on every render.
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mq = window.matchMedia(query);
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches);
}

// True from 768px up (Tailwind's md): lists show as a table instead of cards.
export const useIsTablet = () => useMediaQuery('(min-width: 768px)');

// True from 1024px up: the shell shows the sidebar and the auth pages their two-panel layout.
export const useIsDesktop = () => useMediaQuery('(min-width: 1024px)');

// Where to draw a highlight so it sits on the selected item inside `ref`, and slides there when the
// selection changes. `selector` finds the selected item; `deps` are what change when it does.
// `style` is for an absolutely positioned element in the same container; it stays put (no slide)
// on the first paint so nothing animates in from the corner.
export function useSlideTo(
  ref: RefObject<HTMLElement | null>,
  selector: string,
  deps: unknown[],
): { style: CSSProperties; animate: boolean; found: boolean } {
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [animate, setAnimate] = useState(false);

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const measure = () => {
      const el = root.querySelector<HTMLElement>(selector);
      setBox(
        el ? { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight } : null,
      );
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const watcher = new ResizeObserver(measure);
    watcher.observe(root);
    return () => watcher.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    const id = requestAnimationFrame(() => setAnimate(true));
    return () => cancelAnimationFrame(id);
  }, []);

  return {
    found: box !== null,
    animate,
    style: box
      ? { transform: `translate(${box.x}px, ${box.y}px)`, width: box.w, height: box.h }
      : { opacity: 0 },
  };
}

// A click anywhere on a row or card runs `open`, except on its own buttons and links (they do their
// own thing) and when the user was selecting text. Keyboard users reach the row through the link it
// still has.
export const rowClick =
  (open: () => void) =>
  (e: MouseEvent<HTMLElement>): void => {
    if ((e.target as Element).closest('a, button, [role="menuitem"]')) return;
    if (window.getSelection()?.toString()) return;
    open();
  };
