import { useQueryClient } from '@tanstack/react-query';

// What each change reloads afterwards, by the lists' first query key: the one table to read when a
// screen shows stale data after a change.
export const REFRESH = {
  // A visit's step (confirm, check-in, complete, no-show, cancel) or a field-work check-in: the
  // visit lists, the patient's record and the field-work queue.
  visit: ['appointments', 'patients', 'field-work'],
  // A change only the visit lists show (the "called" mark).
  visitList: ['appointments'],
  // The no-shows run: past unchecked visits only, so no free times or field visits move.
  noShows: ['appointments', 'patients'],
  // A booking or reschedule: the free times too, and a booking from a recall closes it.
  booking: ['appointments', 'slots', 'recalls', 'patients'],
  // A walk-in holds its slot; the field-work queue lists field visits only, so it stays.
  walkIn: ['appointments', 'slots', 'patients'],
  // An exam moves its visit (In exam, Exam done): the visit lists, the record and field work follow.
  exam: ['exams', 'appointments', 'patients', 'field-work'],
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
