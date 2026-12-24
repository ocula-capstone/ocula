import { useQueryClient, QueryClient } from '@tanstack/react-query';
import { ApiError } from '@/api/client';
import { useEffect, useState } from 'react';

// What each change reloads afterwards, by the lists' first query key: the one table to read when a
// screen shows stale data after a change.
export const REFRESH = {
  // A visit's step (confirm, check-in, complete, no-show, cancel) or a field-work check-in: the
  // visit lists, the patient's record and the field-work queue.
  visit: ['appointments', 'patients', 'field-work'],
  // A change only the visit lists show (the "called" mark).
  visitList: ['appointments'],
  // The no-shows run: past unchecked visits only, so no free times move; the field-work queue
  // reloads too, so it never shows an older status than the visit lists.
  noShows: ['appointments', 'patients', 'field-work'],
  // A booking or reschedule: the free times too, and a booking from a recall closes it.
  booking: ['appointments', 'slots', 'recalls', 'patients'],
  // A walk-in holds its slot; the field-work queue lists field visits only, so it stays.
  walkIn: ['appointments', 'slots', 'patients'],
  // An exam moves its visit (In exam, Exam done): the visit lists, the record and field work follow.
  exam: ['exams', 'appointments', 'patients', 'field-work'],
  // A correction to a final exam or a prescription moves no visit: the exams, the record and the
  // patient's own prescriptions follow.
  correction: ['exams', 'prescriptions', 'patients'],
  // An order or payment: the patient's balance and the job orders follow (pickup waits on the
  // balance; picking up completes the order).
  order: ['orders', 'patients', 'job-orders'],
  job: ['job-orders'],
  patient: ['patients'],
  // A recall's action or the recalls run: the patient's record and list show the recall too.
  recall: ['recalls', 'patients'],
  // A company's patients carry its name.
  company: ['companies', 'patients'],
  // Only a company with no patients or visits can be removed.
  companyRemove: ['companies'],
  user: ['users'],
  stock: ['inventory', 'products'],
  branch: ['branches'],
  hours: ['schedules', 'slots'],
  scheduleChange: ['schedule-changes', 'appointments', 'slots'],
  // What the server works out from the settings: open slots (travel time), stock counts (low stock)
  // and recall lists (call window).
  settings: ['slots', 'appointments', 'inventory', 'recalls'],
  notification: ['notifications'],
  report: ['reports'],
} as const satisfies Record<string, readonly string[]>;

// After a change: reloads every list the change's group names (see REFRESH).
export function useRefresh(group: keyof typeof REFRESH) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all(REFRESH[group].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
}

// Retry only failures that may pass on their own: network errors (status 0) and server (5xx)
// errors, at most twice. A 4xx means the request itself is wrong, so asking again changes nothing.
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status > 0 && error.status < 500) return false;
  return failureCount < 2;
}

// The one shared cache for server data. Data counts as fresh for 30 seconds.
export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: shouldRetry } },
});

// Where a list's data stands, as the data hooks give it.
export type LoadState = { isLoading: boolean; error: unknown; retry: () => void };

// The data is in: neither loading nor failed, so counts made from it are facts.
export const loaded = (q: { isLoading: boolean; error: unknown }) => !q.isLoading && !q.error;

// A card's or list's count: "…" while it loads, "—" when it could not be loaded, never a made-up 0.
export const cardValue = (q: { isLoading: boolean; error: unknown }, value: () => string) =>
  q.error ? '—' : q.isLoading ? '…' : value();

// One query's LoadState.
export const loadOf = <E>(q: { isPending: boolean; error: E; refetch: () => unknown }) => ({
  isLoading: q.isPending,
  error: q.error,
  retry: () => void q.refetch(),
});

// Several loads shown as one: any error wins (a part that failed must not read as empty), any
// load still going means loading, and Try again retries them all.
export const mergeLoads = (...loads: LoadState[]): LoadState => ({
  isLoading: loads.some((l) => l.isLoading),
  error: loads.find((l) => l.error)?.error ?? null,
  retry: () => loads.forEach((l) => l.retry()),
});

// `value`, passed on only once it has stopped changing for `ms` (e.g. a search box being typed in),
// so a server search runs once per pause instead of once per key.
export function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}
