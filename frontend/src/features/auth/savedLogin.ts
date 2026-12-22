import { LOGIN_PATH } from '@/features/auth/authContext';
import { normalizePhone } from '@/lib/format';
import { readSaved, writeSaved } from '@/lib/storage';

// Where each account's refresh token is kept, so tabs signed in to the same account share one
// login (signing out in one signs out all of them), while tabs signed in to different accounts
// never touch each other's login.
//
// - localStorage `ocula.login.<userId>`: that account's refresh token, shared by its tabs.
// - localStorage `ocula.lastLogin`: the account signed in most recently; a new tab opens as it.
// - sessionStorage `ocula.tabLogin`: the account this tab is on. It survives a reload of the tab.
//
// Storage can be blocked (private windows, site data switched off) or full, so every access is
// guarded and a copy is kept in memory: the session then lasts for this visit instead of failing.

const PREFIX = 'ocula.login.';
const LAST = 'ocula.lastLogin';
const TAB = 'ocula.tabLogin';
// Before per-account logins every tab shared this one key; it is dropped (a one-time sign-in).
const OLD = 'ocula.refreshToken';
// This tab left its account ("Sign in with another account"): it is signed out here only.
const NONE = '-';

const memory = {
  tokens: new Map<string, string>(),
  tab: null as string | null,
  last: null as string | null,
};

writeSaved(OLD, null);

// The account this tab is on; a tab that has none yet (a new tab) takes the latest sign-in.
function tabAccount(): string | null {
  const tab = memory.tab ?? readSaved(TAB, 'session');
  if (tab === NONE) return null;
  return tab ?? memory.last ?? readSaved(LAST);
}

// The name of the lock and the storage key for an account's login.
const loginKey = (account: string) => `${PREFIX}${account}`;

// This tab's refresh token, or null when it is signed out.
export function readLogin(): string | null {
  const account = tabAccount();
  if (!account) return null;
  // Saving can fail while reading works (storage full): fall back to the copy in memory.
  return readSaved(loginKey(account)) ?? memory.tokens.get(account) ?? null;
}

// Keeps a refresh token for `account` (default: this tab's account) and puts this tab on it.
export function saveLogin(token: string, account = tabAccount()) {
  if (!account) return;
  memory.tokens.set(account, token);
  memory.tab = account;
  memory.last = account;
  writeSaved(loginKey(account), token);
  writeSaved(TAB, account, 'session');
  writeSaved(LAST, account);
}

// Ends this tab's login. Removing the account's token tells its other tabs to sign out too.
export function forgetLogin() {
  const account = tabAccount();
  memory.tab = null;
  writeSaved(TAB, null, 'session');
  if (!account) return;
  memory.tokens.delete(account);
  writeSaved(loginKey(account), null);
  if (memory.last === account) memory.last = null;
  if (readSaved(LAST) === account) writeSaved(LAST, null);
}

// Leaves this tab's account without ending it: its other tabs stay signed in, and this tab can sign
// in to a different account.
export function leaveLogin() {
  memory.tab = NONE;
  writeSaved(TAB, NONE, 'session');
}

// Runs `task` while no other code renews this account's login: refresh tokens work once, so a
// renewal that is cut short (two tabs at once, or a page reload mid-way) loses the new token and
// signs the user out. shortcut: without navigator.locks (Safari before 15.4) it runs unlocked; add
// a localStorage-based lock if those browsers must be supported.
export const withLoginLock = <T>(task: () => Promise<T>): Promise<T> =>
  navigator.locks ? navigator.locks.request(loginKey(tabAccount() ?? 'none'), task) : task();

// "Remember this device" tokens, one per sign-in name (a shared desk computer has several staff).
// The account is unknown until signed in, so they are kept by what was typed: email or phone.
const DEVICES = 'ocula.devices';
const deviceKey = (identifier: string) =>
  normalizePhone(identifier) ?? identifier.trim().toLowerCase();

function readDevices(): Record<string, string> {
  try {
    return JSON.parse(readSaved(DEVICES) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

export const readDeviceToken = (identifier: string): string | undefined =>
  readDevices()[deviceKey(identifier)];

export function saveDeviceToken(identifier: string, token: string) {
  writeSaved(DEVICES, JSON.stringify({ ...readDevices(), [deviceKey(identifier)]: token }));
}

// The sign-in page a reset link was asked from, so the emailed link's "Go to sign in" returns there.
// shortcut: kept on this device only; a link opened elsewhere goes to the patient sign-in.
const RESET_FROM = 'ocula.resetFrom';
export const rememberResetFrom = (path: string) => void writeSaved(RESET_FROM, path);
export const resetFrom = () => readSaved(RESET_FROM) ?? LOGIN_PATH.patient;

// Did another tab just end this tab's login? (The browser tells every tab but the one that changed
// it.)
export const endsThisLogin = (e: StorageEvent): boolean => {
  // key null: all saved data was cleared at once.
  if (e.key === null) return true;
  const account = tabAccount();
  return account !== null && e.key === loginKey(account) && e.newValue === null;
};
