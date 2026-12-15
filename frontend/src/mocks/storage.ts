import { readSaved, writeSaved } from '@/lib/storage';

// Reads a list saved in localStorage. Missing, corrupt or non-list text gives an empty list,
// so a bad saved value can never stop the mock layer from loading.
export function readSavedList(key: string): unknown[] {
  try {
    const value: unknown = JSON.parse(readSaved(key) ?? '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

// The saved list, or `seed()` when none was saved yet (an empty saved list stays empty).
export function readSavedListOr<T>(key: string, seed: () => T[]): T[] {
  return readSaved(key) === null ? seed() : (readSavedList(key) as T[]);
}

// Saves a list in localStorage. Best effort: if the browser refuses, the mock keeps working for
// this session instead of failing the request.
export const writeSavedList = (key: string, list: unknown[]): void => {
  writeSaved(key, JSON.stringify(list));
};
