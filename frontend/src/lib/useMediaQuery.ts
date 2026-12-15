import { useCallback, useSyncExternalStore } from 'react';

// True while the screen matches a CSS media query, e.g. '(min-width: 768px)'.
export function useMediaQuery(query: string) {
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
