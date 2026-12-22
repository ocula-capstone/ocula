// One message at a time, kept for a few seconds: a plain note, or one with an Undo when something
// can be taken back. It lives outside any page so it survives a button that also changes the page.
interface Toast {
  id: number;
  message: string;
  // Missing for a plain message (nothing to take back).
  undo?: () => void;
  // A failure shows an alert mark instead of the done mark.
  error?: boolean;
}
const SHOW_MS = 6000;
let current: Toast | null = null;
export const currentToast = () => current;
let timer: ReturnType<typeof setTimeout> | undefined;
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function dismissUndo() {
  clearTimeout(timer);
  current = null;
  emit();
}

// Shows `message`, with an Undo link that runs `undo` once when there is one. A newer message
// replaces the older one.
export function showUndo(message: string, undo?: () => void) {
  show({ id: nextId++, message, undo });
}

// Shows a failure (usually errorMessage(e)) in the same place, marked as an error.
export const showError = (message: string) => show({ id: nextId++, message, error: true });

function show(toast: Toast) {
  clearTimeout(timer);
  current = toast;
  timer = setTimeout(dismissUndo, SHOW_MS);
  emit();
}

export const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
