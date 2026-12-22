// The browser's saved data (localStorage, or sessionStorage for one tab), safe to call anywhere.
// Storage can be blocked (private windows, site data switched off) or full: a read then finds
// nothing and a write is dropped, instead of throwing. Callers keep a copy in memory when it
// matters.

type Area = 'local' | 'session';

// Inside the try too: even reading `localStorage` throws when the browser blocks it.
const storeOf = (area: Area) => (area === 'local' ? localStorage : sessionStorage);

// The saved text, or null when there is none or storage is blocked.
export function readSaved(key: string, area: Area = 'local'): string | null {
  try {
    return storeOf(area).getItem(key);
  } catch {
    return null;
  }
}

// Saves `value`, or removes the key for null. False when the browser refused.
export function writeSaved(key: string, value: string | null, area: Area = 'local'): boolean {
  try {
    if (value === null) storeOf(area).removeItem(key);
    else storeOf(area).setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

// Whether this tab may reload onto a new version now: at most once a minute, so a page file still
// missing after the reload (offline, a broken deploy) shows the error instead of reloading forever.
export function reloadAllowed(now = Date.now()): boolean {
  if (now - Number(readSaved('ocula.reloadedAt', 'session')) < 60_000) return false;
  return writeSaved('ocula.reloadedAt', String(now), 'session');
}

// A random id. crypto.randomUUID only exists on https and localhost, so a phone opening the dev
// server by its network address (http://192.168…) would fail; getRandomValues works everywhere.
export const randomId = () =>
  Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16)).join('-');
