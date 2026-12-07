import { formatWeekday } from '@/lib/dates';
import { daysOrWeeks } from '@/lib/format';
import type { Recall } from '@/types/clinic';

// How the Recalls screens say a recall: its group on the call list, and when it is due in words.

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
