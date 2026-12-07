import { formatWeekday } from '@/lib/dates';
import { daysOrWeeks } from '@/lib/format';
import type { Recall } from '@/types/clinic';

// How the screens say a recall: its group on the call list, when it is due, and whether the patient
// was reached.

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

// Whether the patient was reached yet: called by staff (with the day), or told by the app.
export function reachedWords(r: Recall): string | undefined {
  if (r.lastContactedOn) return `Called ${formatWeekday(r.lastContactedOn)}`;
  if (r.state === 'notified' && r.hasAccount) return 'Notified in the app';
  return undefined;
}
