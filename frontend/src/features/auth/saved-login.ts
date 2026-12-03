// Where each account's refresh token is kept, so tabs signed in to the same account share one login
// (signing out in one signs out all of them), while tabs signed in to different accounts never touch
// each other's login.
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

const get = (store: () => Storage, key: string): string | null => {
  try {
    return store().getItem(key);
  } catch {
    return null;
  }
};
const put = (store: () => Storage, key: string, value: string | null) => {
  try {
    if (value === null) store().removeItem(key);
    else store().setItem(key, value);
  } catch {
    // kept in memory only
  }
};
const local = () => localStorage;
const session = () => sessionStorage;

put(local, OLD, null);

// The account this tab is on; a tab that has none yet (a new tab) takes the latest sign-in.
export function tabAccount(): string | null {
  const tab = memory.tab ?? get(session, TAB);
  if (tab === NONE) return null;
  return tab ?? memory.last ?? get(local, LAST);
}

// The name of the lock and the storage key for an account's login.
export const loginKey = (account: string) => `${PREFIX}${account}`;

// This tab's refresh token, or null when it is signed out.
export function readLogin(): string | null {
  const account = tabAccount();
  if (!account) return null;
  // Saving can fail while reading works (storage full): fall back to the copy in memory.
  return get(local, loginKey(account)) ?? memory.tokens.get(account) ?? null;
}

// Keeps a refresh token for `account` (default: this tab's account) and puts this tab on it.
export function saveLogin(token: string, account = tabAccount()) {
  if (!account) return;
  memory.tokens.set(account, token);
  memory.tab = account;
  memory.last = account;
  put(local, loginKey(account), token);
  put(session, TAB, account);
  put(local, LAST, account);
}

// Ends this tab's login. Removing the account's token tells its other tabs to sign out too.
export function forgetLogin() {
  const account = tabAccount();
  memory.tab = null;
  put(session, TAB, null);
  if (!account) return;
  memory.tokens.delete(account);
  put(local, loginKey(account), null);
  if (memory.last === account) memory.last = null;
  if (get(local, LAST) === account) put(local, LAST, null);
}

// Leaves this tab's account without ending it: its other tabs stay signed in, and this tab can sign
// in to a different account.
export function leaveLogin() {
  memory.tab = NONE;
  put(session, TAB, NONE);
}

// Did another tab just end this tab's login? (The browser tells every tab but the one that changed it.)
export const endsThisLogin = (e: StorageEvent): boolean => {
  // key null: all saved data was cleared at once.
  if (e.key === null) return true;
  const account = tabAccount();
  return account !== null && e.key === loginKey(account) && e.newValue === null;
};
