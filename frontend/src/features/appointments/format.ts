import type { QueueStatus } from '@/api/fieldWork';
import type { StatusTone } from '@/components/Status';
import { formatShortDate, formatWeekday } from '@/lib/dates';
import { plural } from '@/lib/format';
import type { Appointment } from '@/types/clinic';

// How the appointment screens say things: the list's summary line, a cancelled visit's note, a day
// in words.

// "Showing all 11 visits today, plus 2 that did not happen." The second part only when some did
// not. `when` finishes the sentence: "today", or "on Fri, Nov 27".
export const summaryLine = (shown: number, away: number, when: string): string =>
  shown === 0
    ? `${plural(away, 'visit')} did not happen ${when}.`
    : `Showing all ${plural(shown, 'visit')} ${when}${away > 0 ? `, plus ${away} that did not happen` : ''}.`;

const WHO = { patient: ' by patient', clinic: ' by clinic', other: '' } as const;

// "Cancelled by patient, Nov 25".
export function cancelNote(v: Appointment): string {
  const who = v.cancelledBy ? WHO[v.cancelledBy] : '';
  const when = v.cancelledOn ? `, ${formatShortDate(v.cancelledOn)}` : '';
  return `Cancelled${who}${when}`;
}

// "today" for today, else "on Fri, Nov 27".
export const dayWords = (day: string, today: string): string =>
  day === today ? 'today' : `on ${formatWeekday(day)}`;

// "4 registered · 1 waiting · 0 in exam · 2 done": a field-work queue at a glance.
export const queueWords = (c: Record<'registered' | 'waiting' | 'in_exam' | 'done', number>) =>
  `${c.registered} registered · ${c.waiting} waiting · ${c.in_exam} in exam · ${c.done} done`;

export const QUEUE_TONE: Record<QueueStatus, StatusTone> = {
  Registered: 'neutral',
  Waiting: 'warning',
  'In exam': 'info',
  Done: 'success',
};
