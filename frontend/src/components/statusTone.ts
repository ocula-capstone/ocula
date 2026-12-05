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
