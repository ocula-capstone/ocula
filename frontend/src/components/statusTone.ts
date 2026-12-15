import type { StatusTone } from '@/components/Status';

// Which colour each status word gets, in one place for every screen. Unknown words are neutral.
const STATUS_TONES: Record<string, StatusTone> = {
  Pending: 'warning',
  Waiting: 'warning',
  Confirmed: 'success',
  Completed: 'brand',
  Paid: 'success',
  'Exam done': 'success',
  'In stock': 'success',
  'Due today': 'warning',
  Unpaid: 'warning',
  'Needs review': 'warning',
  Low: 'warning',
  'In exam': 'info',
  Booked: 'neutral',
  Cancelled: 'neutral',
  'No-show': 'danger',
  Partial: 'info',
  Overdue: 'danger',
  'Out of stock': 'danger',
};

export const statusTone = (status: string): StatusTone => STATUS_TONES[status] ?? 'neutral';

// The tinted fill and ink of each tone, from the status tokens in index.css: shared by every status
// pill, so a colour changes in one place. Brand is the navy tint for what is closed and done.
export const TONE_FILL: Record<StatusTone, string> = {
  neutral: 'bg-neutral-soft text-ink',
  info: 'bg-info-soft text-info-ink',
  success: 'bg-success-soft text-success-ink',
  warning: 'bg-warning-soft text-warning-ink',
  danger: 'bg-danger-soft text-danger-ink',
  brand: 'bg-brand/10 text-ink',
};
