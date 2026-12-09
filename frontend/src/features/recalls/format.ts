import { formatWeekday } from '@/lib/dates';
import { daysOrWeeks } from '@/lib/format';
import type { Appointment, Recall } from '@/types/clinic';

// How the call list says things: a recall's group and due date, and whether a patient was reached.

export type RecallGroup = 'Overdue' | 'Due today' | 'Upcoming';
export const RECALL_GROUPS: RecallGroup[] = ['Overdue', 'Due today', 'Upcoming'];

export const recallGroup = (r: Recall): RecallGroup =>
  r.daysOverdue > 0 ? 'Overdue' : r.daysOverdue === 0 ? 'Due today' : 'Upcoming';

// "3 weeks overdue", "5 days overdue", "due today", "due Mon, Dec 14".
export function dueWords(r: Recall): string {
  const late = r.daysOverdue;
  if (late === 0) return 'due today';
  if (late < 0) return `due ${formatWeekday(r.dueDate)}`;
  return `${daysOrWeeks(late)} overdue`;
}

// "Called Mon, Dec 7 by Rica Santos" (recalls do not say who yet: question 11 for Renz).
const calledWords = (day: string, by?: string) =>
  `Called ${formatWeekday(day)}${by ? ` by ${by}` : ''}`;

// Whether the patient was reached yet: called by staff (with the day), or told by the app.
export function reachedWords(r: Recall): string | undefined {
  if (r.lastContactedOn) return calledWords(r.lastContactedOn);
  if (r.state === 'notified' && r.hasAccount) return 'Notified in the app';
  return undefined;
}

// The same for a visit or a job order: called by staff, or a patient with a login whom the app tells
// instead (`inApp`), so they need no call.
export function callWords(
  x: Pick<Appointment, 'lastContactedOn' | 'contactedBy' | 'hasAccount'>,
  inApp: string,
): string | undefined {
  if (x.lastContactedOn) return calledWords(x.lastContactedOn, x.contactedBy);
  return x.hasAccount ? inApp : undefined;
}
