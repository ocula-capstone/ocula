import type { MouseEvent } from 'react';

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
